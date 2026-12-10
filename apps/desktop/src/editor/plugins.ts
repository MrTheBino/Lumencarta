import { invoke } from '@tauri-apps/api/core';
import type { ExtensionRegistry } from '@lumencarta/core';
import {
  parseManifest,
  PluginConnection,
  registerPlugin,
  WORKER_PRELUDE,
  type HostMessage,
  type PluginMessage,
  type PluginPort,
} from '@lumencarta/plugin-api/host';
import { z } from 'zod';
import type { PluginFile } from './plugin-install';

/** One folder of the plugin folder, as the shell reads it. */
export interface PluginSource {
  readonly folder: string;
  readonly manifest: string | null;
  readonly code: string | null;
  readonly error: string | null;
}

export type Decision = 'granted' | 'denied';
/** `plugins.json`: the user's decisions and the plugins switched off, shared with the MCP server. */
export interface Grants {
  readonly permissions: Record<string, Record<string, Decision>>;
  readonly disabled: readonly string[];
}

/** What the app needs from its shell for plugins (Tauri, or a test host in the browser build). */
export interface PluginHost {
  dir(): Promise<string>;
  list(): Promise<PluginSource[]>;
  grants(): Promise<Grants>;
  setGrant(pluginId: string, permission: string, decision: Decision): Promise<Grants>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  /** P11-05: install or update from checked files, remove, switch off and on. */
  install(pluginId: string, files: readonly PluginFile[]): Promise<void>;
  remove(pluginId: string): Promise<Grants>;
  setEnabled(pluginId: string, enabled: boolean): Promise<Grants>;
}

const grantsSchema = z.object({
  permissions: z.record(z.string(), z.record(z.string(), z.enum(['granted', 'denied']))),
  disabled: z.array(z.string()).catch([]).default([]),
});

function parseGrants(raw: unknown): Grants {
  const parsed = grantsSchema.safeParse(raw);
  return parsed.success ? parsed.data : { permissions: {}, disabled: [] };
}

export const tauriPluginHost: PluginHost = {
  dir: () => invoke<string>('plugins_dir'),
  list: () => invoke<PluginSource[]>('list_plugins'),
  grants: async () => parseGrants(await invoke('get_plugin_grants')),
  setGrant: async (pluginId, permission, decision) =>
    parseGrants(await invoke('set_plugin_grant', { pluginId, permission, decision })),
  readFile: (path) => invoke<string>('read_text_file', { path }),
  writeFile: (path, contents) => invoke<undefined>('write_text_file', { path, contents }),
  install: (pluginId, files) => invoke<undefined>('install_plugin', { pluginId, files }),
  remove: async (pluginId) => parseGrants(await invoke('remove_plugin', { pluginId })),
  setEnabled: async (pluginId, enabled) =>
    parseGrants(await invoke('set_plugin_enabled', { pluginId, enabled })),
};

declare global {
  interface Window {
    /** Plugins the browser build loads (Playwright tests put them here). */
    __lumencartaTestPlugins?: PluginSource[];
  }
}

/** Plugins and files in memory, for the browser build and its tests. */
export function memoryPluginHost(): PluginHost & { readonly files: Map<string, string> } {
  let grants: Grants = { permissions: {}, disabled: [] };
  const files = new Map<string, string>();
  let plugins: PluginSource[] | null = null;
  const sources = () => (plugins ??= [...(window.__lumencartaTestPlugins ?? [])]);
  return {
    files,
    dir: () => Promise.resolve('(browser build)'),
    list: () => Promise.resolve(sources()),
    install: (pluginId, pluginFiles) => {
      const manifest = pluginFiles.find((f) => f.name === 'plugin.json')?.text ?? null;
      const main = manifest ? (JSON.parse(manifest) as { main?: string }).main : undefined;
      const code = pluginFiles.find((f) => f.name === main)?.text ?? null;
      plugins = [
        ...sources().filter((p) => p.folder !== pluginId),
        { folder: pluginId, manifest, code, error: null },
      ].sort((a, b) => a.folder.localeCompare(b.folder));
      return Promise.resolve();
    },
    remove: (pluginId) => {
      plugins = sources().filter((p) => p.folder !== pluginId);
      const permissions = Object.fromEntries(
        Object.entries(grants.permissions).filter(([id]) => id !== pluginId),
      );
      grants = { permissions, disabled: grants.disabled.filter((d) => d !== pluginId) };
      return Promise.resolve(grants);
    },
    setEnabled: (pluginId, enabled) => {
      const others = grants.disabled.filter((d) => d !== pluginId);
      grants = { ...grants, disabled: enabled ? others : [...others, pluginId].sort() };
      return Promise.resolve(grants);
    },
    grants: () => Promise.resolve(grants),
    setGrant: (pluginId, permission, decision) => {
      grants = {
        ...grants,
        permissions: {
          ...grants.permissions,
          [pluginId]: { ...grants.permissions[pluginId], [permission]: decision },
        },
      };
      return Promise.resolve(grants);
    },
    readFile: (path) => {
      const text = files.get(path);
      return text === undefined
        ? Promise.reject(new Error(`No such file: ${path}`))
        : Promise.resolve(text);
    },
    writeFile: (path, text) => {
      files.set(path, text);
      return Promise.resolve();
    },
  };
}

/**
 * Runs plugin code in a Web Worker made from a blob (ADR-0019): no DOM, no Tauri IPC, and the
 * prelude removes network globals before the plugin's code runs.
 */
export function webWorkerPort(code: string): PluginPort {
  const source =
    `${WORKER_PRELUDE}(function (m) { self.postMessage(m); },` +
    ` function (h) { self.onmessage = function (e) { h(e.data); }; });\n${code}`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(url, { name: 'lumencarta-plugin' });
  const errorHandlers: ((message: string) => void)[] = [];
  worker.onerror = (event) => {
    event.preventDefault();
    for (const handler of errorHandlers) handler(event.message || 'the worker failed');
  };
  return {
    post: (message: HostMessage) => {
      worker.postMessage(message);
    },
    onMessage: (handler) => {
      worker.onmessage = (event: MessageEvent<PluginMessage>) => {
        handler(event.data);
      };
    },
    onError: (handler) => errorHandlers.push(handler),
    terminate: () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    },
  };
}

/** A command or exporter of a plugin, for the Plugins panel. */
export interface PluginEntryInfo {
  readonly type: string;
  readonly title: string;
  readonly description: string;
  /** JSON Schema of the parameters (the panel builds its form from it). */
  readonly params: Record<string, unknown>;
  readonly example: Record<string, unknown>;
  readonly fileExtension: string | null;
}

/** One plugin folder as the Plugins panel shows it. */
export interface PluginStatus {
  readonly folder: string;
  readonly id: string | null;
  /** False when the user switched it off (it is not loaded). */
  readonly enabled: boolean;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly permissions: readonly string[];
  readonly entries: readonly PluginEntryInfo[];
  readonly error: string | null;
}

/** Loads the plugins into the editor's registry and keeps their workers (one per plugin). */
export class PluginManager {
  readonly #connections: PluginConnection[] = [];
  grants: Grants = { permissions: {}, disabled: [] };

  constructor(
    readonly host: PluginHost,
    private readonly registry: ExtensionRegistry,
    private readonly startWorker: (code: string) => PluginPort = webWorkerPort,
  ) {}

  /** Loads every plugin folder; broken plugins are reported, the others still load. */
  async load(): Promise<PluginStatus[]> {
    this.close();
    this.grants = await this.host.grants();
    const statuses: PluginStatus[] = [];
    const seen = new Map<string, string>();
    for (const source of await this.host.list()) {
      const base = {
        folder: source.folder,
        id: null,
        enabled: true,
        name: source.folder,
        version: '',
        description: '',
        permissions: [],
        entries: [],
      };
      if (source.manifest === null) {
        statuses.push({ ...base, error: source.error ?? 'No plugin.json in this folder.' });
        continue;
      }
      const parsed = parseManifest(source.manifest);
      if (!parsed.ok) {
        statuses.push({ ...base, error: parsed.message });
        continue;
      }
      const m = parsed.manifest;
      const known = {
        ...base,
        id: m.id,
        name: m.name,
        version: m.version,
        description: m.description,
        permissions: m.permissions,
      };
      if (this.grants.disabled.includes(m.id)) {
        statuses.push({ ...known, enabled: false, error: null });
        continue;
      }
      const other = seen.get(m.id);
      if (other !== undefined) {
        statuses.push({
          ...known,
          error: `The ID "${m.id}" is already used by folder "${other}".`,
        });
        continue;
      }
      if (source.code === null) {
        statuses.push({ ...known, error: source.error ?? `Cannot read its script "${m.main}".` });
        continue;
      }
      const code = source.code;
      const connection = new PluginConnection(m, () => this.startWorker(code), {
        readFile: (path) => this.host.readFile(path),
        writeFile: (path, text) => this.host.writeFile(path, text),
        granted: (id) =>
          Promise.resolve(
            Object.entries(this.grants.permissions[id] ?? {})
              .filter(([, decision]) => decision === 'granted')
              .map(([permission]) => permission),
          ),
        log: (id, message) => {
          console.info(`[plugin ${id}] ${message}`);
        },
      });
      const result = await registerPlugin(this.registry, connection);
      if (!result.ok) {
        connection.close();
        statuses.push({ ...known, error: result.message });
        continue;
      }
      seen.set(m.id, source.folder);
      this.#connections.push(connection);
      statuses.push({ ...known, entries: this.#entries(m.id), error: null });
    }
    return statuses;
  }

  #entries(pluginId: string): PluginEntryInfo[] {
    const info = (
      e: {
        type: string;
        title: string;
        description: string;
        params: z.ZodObject;
        example: Record<string, unknown>;
      },
      fileExtension: string | null,
    ): PluginEntryInfo => ({
      type: e.type,
      title: e.title,
      description: e.description,
      params: z.toJSONSchema(e.params, { io: 'input', unrepresentable: 'any' }),
      example: e.example,
      fileExtension,
    });
    return [
      ...this.registry.pluginCommands
        .list()
        .filter((c) => c.pluginId === pluginId)
        .map((c) => info(c, null)),
      ...this.registry.pluginExporters
        .list()
        .filter((e) => e.pluginId === pluginId)
        .map((e) => info(e, e.fileExtension)),
    ];
  }

  /** Stores the user's decision; it applies to the next call at once. */
  async decide(pluginId: string, permission: string, decision: Decision): Promise<void> {
    this.grants = await this.host.setGrant(pluginId, permission, decision);
  }

  /** Stops all plugin workers and removes their commands. */
  close(): void {
    for (const connection of this.#connections) {
      connection.close();
      this.registry.unregisterPlugin(connection.manifest.id);
    }
    this.#connections.length = 0;
  }
}
