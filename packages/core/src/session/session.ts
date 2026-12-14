import { fillGeneratedIds } from '../commands/dispatch';
import { parseRecording, replayRecording } from './recording';
import type { CommandErrorCode, Invocation } from '../commands/types';
import { MapDocument, type HistorySummary } from '../document/document';
import type { HistoryLimits } from '../document/history';
import { FILE_EXTENSION, parseMap, serializeMap, type FileErrorCode } from '../file/format';
import { createMap, NEW_MAP_DEFAULTS, type NewMapOptions } from '../model/factory';
import type { IdGenerator } from '../model/ids';
import { checkElements } from '../elements/validate';
import { checkInvariants } from '../model/invariants';
import { openPicturePath, storedPicturePath, withPicturePaths } from '../file/picture-paths';
import type { MapState } from '../model/types';
import type { ExtensionRegistry } from '../registry/registry';
import type { PluginError } from '../plugin-commands/definitions';
import { pluginResultPatch } from '../plugin-commands/result-patch';

/** Reads and writes text files. The desktop app uses Tauri, the MCP server uses Node's `fs`. */
export interface FileAccess {
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
}

export type SessionErrorCode =
  | 'unsaved_changes'
  | 'no_path'
  | 'wrong_extension'
  | 'file_error'
  | 'invalid_options'
  | 'invalid_map'
  | 'command_failed'
  | 'invalid_recording'
  | 'replay_failed'
  | PluginError['code'];

export interface SessionError {
  readonly code: SessionErrorCode | CommandErrorCode | FileErrorCode;
  readonly message: string;
}

export type SessionResult<T> =
  ({ readonly ok: true } & T) | { readonly ok: false; readonly error: SessionError };

/** Everything a client needs to know about the open map. */
export interface SessionSnapshot {
  readonly map: MapState;
  readonly path: string | null;
  readonly history: HistorySummary;
}

/** A snapshot after a command: plus the IDs generated for it and notes about the change. */
export interface DispatchSnapshot extends SessionSnapshot {
  readonly generated?: Readonly<Record<string, string>>;
  readonly notes?: readonly string[];
}

export interface SessionOptions {
  readonly registry: ExtensionRegistry;
  readonly ids: IdGenerator;
  readonly files: FileAccess;
  readonly historyLimits?: HistoryLimits;
  /** Called with the file of the open map after it was opened, saved or restored. */
  readonly onFile?: (path: string) => void;
}

/**
 * An editing session: one open map with its history and file path (ADR-0008). The desktop app,
 * the headless MCP server and the live bridge all use these operations, so they behave alike.
 */
export class EditorSession {
  readonly document: MapDocument;
  #path: string | null = null;

  constructor(private readonly options: SessionOptions) {
    this.document = new MapDocument(
      options.registry,
      createMap(NEW_MAP_DEFAULTS, options.ids),
      options.historyLimits,
    );
  }

  get path(): string | null {
    return this.#path;
  }

  snapshot(): SessionSnapshot {
    return { map: this.document.state, path: this.#path, history: this.document.history };
  }

  /** Starts a new map. Refuses to discard unsaved changes unless `force` is set. */
  createMap(options: Partial<NewMapOptions>, force = false): SessionResult<SessionSnapshot> {
    const guard = this.#guardUnsaved(force);
    if (guard) return guard;
    const merged = { ...NEW_MAP_DEFAULTS, ...options };
    const map = createMap(merged, this.options.ids);
    const check = this.options.registry.commands.get('map.setProperties')?.params.safeParse({
      name: merged.name,
      widthCells: merged.widthCells,
      heightCells: merged.heightCells,
      cellSizePx: merged.cellSizePx,
    });
    if (check && !check.success) {
      return fail(
        'invalid_options',
        `Invalid map options: ${check.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    // A new map starts with the packs of the map open before (UI-3).
    const packs = this.document.state.packs;
    this.document.replace(packs ? { ...map, packs } : map);
    this.#path = null;
    return { ok: true, ...this.snapshot() };
  }

  /**
   * Replaces the open map with one made elsewhere (an importer). It has no file path until saved
   * and a fresh history. Refuses to discard unsaved changes unless `force` is set.
   */
  adoptMap(map: MapState, force = false): SessionResult<SessionSnapshot> {
    const guard = this.#guardUnsaved(force);
    if (guard) return guard;
    const problems = [...checkInvariants(map), ...checkElements(map, this.options.registry)];
    if (problems.length > 0)
      return fail('invalid_map', `The map is not valid: ${problems.slice(0, 3).join('; ')}`);
    this.document.replace(map);
    this.#path = null;
    return { ok: true, ...this.snapshot() };
  }

  /**
   * Puts back unsaved work after a crash (autosave recovery): the map with the file it belongs to,
   * marked as unsaved, so saving writes it to that file. Checked like a loaded map.
   */
  restoreUnsaved(map: MapState, path: string | null): SessionResult<SessionSnapshot> {
    const problems = [...checkInvariants(map), ...checkElements(map, this.options.registry)];
    if (problems.length > 0)
      return fail('invalid_map', `The map is not valid: ${problems.slice(0, 3).join('; ')}`);
    this.document.replace(map, { unsaved: true });
    this.#path = path;
    if (path !== null) this.options.onFile?.(path);
    return { ok: true, ...this.snapshot() };
  }

  /** Runs a command. Missing generated IDs are filled in. */
  dispatch(invocation: Invocation): SessionResult<DispatchSnapshot> {
    const command = this.options.registry.commands.get(invocation.type);
    const params = command
      ? fillGeneratedIds(command, invocation.params, this.options.ids)
      : invocation.params;
    const result = this.document.dispatch({ type: invocation.type, params });
    if (!result.ok) return { ok: false, error: result.error };
    // The IDs the session made up for the caller (left out generated-ID parameters).
    const given = (invocation.params ?? {}) as Record<string, unknown>;
    const filled = params as Record<string, unknown>;
    const generated = Object.fromEntries(
      (command?.generatedIds ?? [])
        .filter((key) => given[key] === undefined && typeof filled[key] === 'string')
        .map((key) => [key, filled[key] as string]),
    );
    return {
      ok: true,
      ...this.snapshot(),
      ...(Object.keys(generated).length > 0 && { generated }),
      ...(result.notes && { notes: result.notes }),
    };
  }

  /**
   * Runs a plugin command (ADR-0019): the plugin gets a copy of the map and returns a new one,
   * which becomes one undo step labelled with the command's title. Refused if the map changed
   * while the plugin ran.
   */
  async runPluginCommand(invocation: Invocation): Promise<SessionResult<SessionSnapshot>> {
    const registry = this.options.registry;
    const command = registry.pluginCommands.get(invocation.type);
    if (!command) return fail('unknown_command', `Unknown command "${invocation.type}".`);
    const parsed = command.params.safeParse(invocation.params ?? {});
    if (!parsed.success) {
      return fail(
        'invalid_params',
        `Invalid parameters for "${command.type}": ${parsed.error.issues.map((i) => `${i.path.join('.') || '(params)'}: ${i.message}`).join('; ')}`,
      );
    }
    const before = this.document.state;
    const result = await command.run(before, parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    if (this.document.state !== before) {
      return fail(
        'conflict',
        `The map changed while "${command.title}" ran; nothing was applied. Run it again.`,
      );
    }
    const patch = pluginResultPatch(before, result.value, registry);
    if (!patch.ok) return fail(patch.code, `${command.title}: ${patch.message}`);
    const applied = this.document.transaction(command.title, () =>
      this.document.dispatch({ type: 'layers.patchMany', params: { patches: patch.patches } }),
    );
    if (!applied.ok) return { ok: false, error: applied.error };
    return { ok: true, ...this.snapshot() };
  }

  /** Runs a plugin exporter on the open map; returns the text of the file. */
  async runPluginExport(
    type: string,
    params: unknown,
  ): Promise<SessionResult<{ readonly text: string; readonly fileExtension: string }>> {
    const exporter = this.options.registry.pluginExporters.get(type);
    if (!exporter) return fail('unknown_command', `Unknown exporter "${type}".`);
    const parsed = exporter.params.safeParse(params ?? {});
    if (!parsed.success) {
      return fail(
        'invalid_params',
        `Invalid parameters for "${exporter.type}": ${parsed.error.issues.map((i) => `${i.path.join('.') || '(params)'}: ${i.message}`).join('; ')}`,
      );
    }
    const result = await exporter.run(this.document.state, parsed.data);
    if (!result.ok) return { ok: false, error: result.error };
    if (typeof result.value !== 'string')
      return fail('invalid_result', `${exporter.title}: the plugin did not return text.`);
    return { ok: true, text: result.value, fileExtension: exporter.fileExtension };
  }

  undo(steps = 1): SessionResult<{ readonly undone: readonly string[] } & SessionSnapshot> {
    return { ok: true, undone: this.document.undo(steps), ...this.snapshot() };
  }

  redo(steps = 1): SessionResult<{ readonly redone: readonly string[] } & SessionSnapshot> {
    return { ok: true, redone: this.document.redo(steps), ...this.snapshot() };
  }

  /** Opens a map file. Refuses to discard unsaved changes unless `force` is set. */
  async open(
    path: string,
    force = false,
  ): Promise<SessionResult<SessionSnapshot & { readonly migratedFrom: number | null }>> {
    const guard = this.#guardUnsaved(force);
    if (guard) return guard;
    let text: string;
    try {
      text = await this.options.files.read(path);
    } catch (error) {
      return fail('file_error', `Cannot read "${path}": ${messageOf(error)}`);
    }
    const parsed = parseMap(text, undefined, this.options.registry);
    if (!parsed.ok)
      return {
        ok: false,
        error: { code: parsed.error.code, message: `${path}: ${parsed.error.message}` },
      };
    // Pictures beside or below the map file are stored relative to it (Q-160).
    this.document.replace(withPicturePaths(parsed.map, (p) => openPicturePath(p, path)));
    this.#path = path;
    this.options.onFile?.(path);
    return { ok: true, migratedFrom: parsed.migratedFrom, ...this.snapshot() };
  }

  /**
   * Replays a recording (ADR-0025): its start map and steps in a fresh document; the result
   * becomes the open map, like an opened file without history. Refuses to discard unsaved
   * changes unless `force` is set. Says whether the result equals the recorded end exactly.
   */
  async replay(
    path: string,
    force = false,
  ): Promise<
    SessionResult<SessionSnapshot & { readonly steps: number; readonly matches: boolean }>
  > {
    const guard = this.#guardUnsaved(force);
    if (guard) return guard;
    let text: string;
    try {
      text = await this.options.files.read(path);
    } catch (error) {
      return fail('file_error', `Cannot read "${path}": ${messageOf(error)}`);
    }
    const parsed = parseRecording(text);
    if (!parsed.ok) return fail('invalid_recording', `${path}: ${parsed.message}`);
    const result = replayRecording(this.options.registry, parsed.recording);
    if (!result.ok) return fail('replay_failed', `${path}: ${result.message}`);
    this.document.replace(result.map);
    this.#path = null;
    return { ok: true, steps: result.steps, matches: result.matches, ...this.snapshot() };
  }

  /** Saves to `path`, or to the current path when omitted. */
  async save(path?: string): Promise<SessionResult<SessionSnapshot>> {
    const target = path ?? this.#path;
    if (target === null) {
      return fail(
        'no_path',
        'This map has not been saved yet. Give a file path ending in .lumencarta.',
      );
    }
    if (!target.endsWith(FILE_EXTENSION)) {
      return fail('wrong_extension', `Map files must end in ${FILE_EXTENSION}: "${target}"`);
    }
    try {
      const stored = withPicturePaths(this.document.state, (p) => storedPicturePath(p, target));
      await this.options.files.write(target, serializeMap(stored));
    } catch (error) {
      return fail('file_error', `Cannot write "${target}": ${messageOf(error)}`);
    }
    this.#path = target;
    this.document.markSaved();
    this.options.onFile?.(target);
    return { ok: true, ...this.snapshot() };
  }

  #guardUnsaved(force: boolean): { ok: false; error: SessionError } | undefined {
    if (!force && this.document.history.isDirty) {
      return {
        ok: false,
        error: {
          code: 'unsaved_changes',
          message:
            'The open map has unsaved changes. Save it first, or repeat with force: true to discard them.',
        },
      };
    }
    return undefined;
  }
}

function fail(code: SessionError['code'], message: string): { ok: false; error: SessionError } {
  return { ok: false, error: { code, message } };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
