/**
 * The host side of plugins (ADR-0019): runs a plugin's worker, answers its calls within the
 * granted permissions, and registers its commands and exporters in the extension registry.
 * Used by the MCP server (worker_thread) and the app (Web Worker); the worker itself is made by
 * them through `PluginPort`.
 */
import type { ExtensionRegistry, MapState, PluginError, PluginRunResult } from '@lumencarta/core';
import { z } from 'zod';
import { NAME_PATTERN } from './define';
import { pluginNames, type PluginManifest } from './manifest';
import type {
  CommandDescription,
  HostMessage,
  Permission,
  PluginDescription,
  PluginMessage,
  WireError,
} from './protocol';

export {
  parseManifest,
  pluginManifestSchema,
  pluginNames,
  type ManifestResult,
  type PluginManifest,
} from './manifest';
export {
  HOST_CHANNEL_KEY,
  PERMISSIONS,
  type HostChannel,
  type HostMessage,
  type Permission,
  type PluginDescription,
  type PluginMessage,
} from './protocol';

/** A running worker with one plugin in it. */
export interface PluginPort {
  post(message: HostMessage): void;
  onMessage(handler: (message: PluginMessage) => void): void;
  /** The worker failed: a syntax error in the plugin, an uncaught error, or it ended. */
  onError(handler: (message: string) => void): void;
  terminate(): void;
}

/** What the host does for plugins. File access is only called after the permission check. */
export interface PluginServices {
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  /** Permissions the user granted the plugin; read on every call, so a new grant applies at once. */
  granted(pluginId: string): Promise<readonly string[]>;
  log(pluginId: string, message: string): void;
}

/** A command needs at most this long, then the worker is stopped (it may loop forever). */
export const DEFAULT_PLUGIN_TIMEOUT_MS = 30_000;

const PERMISSION_TEXT: Record<Permission, string> = {
  'files.read': 'read files',
  'files.write': 'write files',
};

const RESULT_CODES = new Set<PluginError['code']>([
  'plugin_failed',
  'plugin_timeout',
  'permission_denied',
  'invalid_params',
  'invalid_result',
]);

function toPluginError(error: WireError): PluginError {
  const code = RESULT_CODES.has(error.code as PluginError['code'])
    ? (error.code as PluginError['code'])
    : 'plugin_failed';
  return { code, message: error.message };
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

interface Waiting {
  resolve: (result: PluginRunResult<unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * One plugin's worker. Starts it on first use, restarts it after a crash or a timeout, and checks
 * every call of the plugin against plugin.json and the user's grants.
 */
export class PluginConnection {
  #port: PluginPort | undefined;
  #nextId = 1;
  readonly #waiting = new Map<number, Waiting>();
  readonly #timeoutMs: number;

  constructor(
    readonly manifest: PluginManifest,
    private readonly startWorker: () => PluginPort,
    private readonly services: PluginServices,
    options: { readonly timeoutMs?: number } = {},
  ) {
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_PLUGIN_TIMEOUT_MS;
  }

  describe(): Promise<PluginRunResult<unknown>> {
    return this.#request((id) => ({ kind: 'describe', id }));
  }

  run(name: string, map: MapState, params: unknown): Promise<PluginRunResult<unknown>> {
    return this.#request((id) => ({ kind: 'run', id, name, map, params }));
  }

  export(name: string, map: MapState, params: unknown): Promise<PluginRunResult<unknown>> {
    return this.#request((id) => ({ kind: 'export', id, name, map, params }));
  }

  /** Stops the worker; later requests start a new one. */
  close(): void {
    this.#stop({ code: 'plugin_failed', message: `Plugin "${this.manifest.id}" was stopped.` });
  }

  #request(make: (id: number) => HostMessage): Promise<PluginRunResult<unknown>> {
    const id = this.#nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.#stop({
          code: 'plugin_timeout',
          message: `Plugin "${this.manifest.id}" did not answer within ${String(this.#timeoutMs / 1000)} s and was stopped.`,
        });
      }, this.#timeoutMs);
      this.#waiting.set(id, { resolve, timer });
      try {
        this.#ensurePort().post(make(id));
      } catch (error) {
        this.#finish(id, {
          ok: false,
          error: {
            code: 'plugin_failed',
            message: `Cannot send to plugin "${this.manifest.id}": ${messageOf(error)}`,
          },
        });
      }
    });
  }

  #ensurePort(): PluginPort {
    if (this.#port) return this.#port;
    const port = this.startWorker();
    this.#port = port;
    port.onMessage((message) => {
      if (this.#port !== port) return;
      if (message.kind === 'result') {
        this.#finish(
          message.id,
          message.ok
            ? { ok: true, value: message.value }
            : { ok: false, error: toPluginError(message.error) },
        );
      } else {
        void this.#answer(port, message);
      }
    });
    port.onError((text) => {
      if (this.#port !== port) return;
      this.#stop({
        code: 'plugin_failed',
        message: `Plugin "${this.manifest.id}" failed: ${text}`,
      });
    });
    return port;
  }

  #finish(id: number, result: PluginRunResult<unknown>): void {
    const waiting = this.#waiting.get(id);
    if (!waiting) return;
    this.#waiting.delete(id);
    clearTimeout(waiting.timer);
    waiting.resolve(result);
  }

  #stop(error: PluginError): void {
    const port = this.#port;
    this.#port = undefined;
    port?.terminate();
    for (const id of [...this.#waiting.keys()]) this.#finish(id, { ok: false, error });
  }

  async #answer(port: PluginPort, call: Extract<PluginMessage, { kind: 'call' }>): Promise<void> {
    const reply = (message: HostMessage): void => {
      if (this.#port === port) port.post(message);
    };
    try {
      const value = await this.#perform(call);
      reply({ kind: 'reply', id: call.id, ok: true, value });
    } catch (error) {
      const wire: WireError =
        error instanceof PermissionError
          ? { code: 'permission_denied', message: error.message }
          : { code: 'file_error', message: messageOf(error) };
      reply({ kind: 'reply', id: call.id, ok: false, error: wire });
    }
  }

  async #perform(call: Extract<PluginMessage, { kind: 'call' }>): Promise<unknown> {
    const [first, second] = call.args;
    switch (call.method) {
      case 'log':
        this.services.log(this.manifest.id, String(first));
        return undefined;
      case 'files.read':
        await this.#require('files.read');
        return this.services.readFile(String(first));
      case 'files.write':
        await this.#require('files.write');
        await this.services.writeFile(String(first), String(second));
        return undefined;
    }
  }

  async #require(permission: Permission): Promise<void> {
    const { id, name } = this.manifest;
    if (!this.manifest.permissions.includes(permission)) {
      throw new PermissionError(
        `Plugin "${name}" may not ${PERMISSION_TEXT[permission]}: it does not ask for "${permission}" in its plugin.json.`,
      );
    }
    const granted = await this.services.granted(id);
    if (!granted.includes(permission)) {
      throw new PermissionError(
        `Plugin "${name}" may not ${PERMISSION_TEXT[permission]}: the permission "${permission}" was not granted. Grant it in Lumencarta under Plugins.`,
      );
    }
  }
}

class PermissionError extends Error {
  override readonly name = 'PermissionError';
}

const descriptionSchema = z.object({
  apiVersion: z.number(),
  commands: z.array(z.looseObject({ name: z.string() })),
  exporters: z.array(z.looseObject({ name: z.string(), fileExtension: z.string() })),
});

function paramsSchemaOf(entry: CommandDescription): z.ZodObject {
  const schema = z.fromJSONSchema(entry.params);
  if (!(schema instanceof z.ZodObject)) {
    throw new Error(`The parameters of "${entry.name}" must be an object schema (z.object).`);
  }
  return schema;
}

export type LoadResult =
  | {
      readonly ok: true;
      /** Types of the registered commands and exporters. */
      readonly commands: readonly string[];
      readonly exporters: readonly string[];
    }
  | { readonly ok: false; readonly message: string };

/**
 * Asks the plugin what it offers and registers its commands and exporters. On any problem
 * nothing of it stays registered and the message says what is wrong.
 */
export async function registerPlugin(
  registry: ExtensionRegistry,
  connection: PluginConnection,
): Promise<LoadResult> {
  const { id } = connection.manifest;
  const described = await connection.describe();
  if (!described.ok) return { ok: false, message: described.error.message };
  const parsed = descriptionSchema.safeParse(described.value);
  if (!parsed.success) {
    return {
      ok: false,
      message: `Plugin "${id}" did not describe itself; does it call definePlugin?`,
    };
  }
  const description = parsed.data as unknown as PluginDescription;
  const registered: string[] = [];
  try {
    const commands = description.commands.map((entry) => {
      const names = checkedNames(id, entry);
      registry.registerPluginCommand({
        ...names,
        title: entry.title,
        description: entry.description,
        params: paramsSchemaOf(entry),
        example: entry.example,
        pluginId: id,
        run: async (map, params) => {
          const result = await connection.run(entry.name, map, params);
          return result.ok ? { ok: true, value: result.value as MapState } : result;
        },
      });
      registered.push(names.type);
      return names.type;
    });
    const exporters = description.exporters.map((entry) => {
      const names = checkedNames(id, entry);
      if (!/^[a-z0-9]{1,10}$/.test(entry.fileExtension)) {
        throw new Error(`Exporter "${entry.name}": fileExtension must be like "json" (no dot).`);
      }
      registry.registerPluginExporter({
        ...names,
        title: entry.title,
        description: entry.description,
        params: paramsSchemaOf(entry),
        example: entry.example,
        pluginId: id,
        fileExtension: entry.fileExtension,
        run: async (map, params) => {
          const result = await connection.export(entry.name, map, params);
          return result.ok ? { ok: true, value: result.value as string } : result;
        },
      });
      registered.push(names.type);
      return names.type;
    });
    return { ok: true, commands, exporters };
  } catch (error) {
    // Only what this call registered: another plugin may use the same ID.
    registry.pluginCommands.removeWhere((c) => registered.includes(c.type));
    registry.pluginExporters.removeWhere((e) => registered.includes(e.type));
    return { ok: false, message: `Plugin "${id}": ${messageOf(error)}` };
  }
}

function checkedNames(
  pluginId: string,
  entry: CommandDescription,
): { type: string; mcpName: string } {
  if (!NAME_PATTERN.test(entry.name)) {
    throw new Error(`invalid command name "${entry.name}".`);
  }
  return pluginNames(pluginId, entry.name);
}

/**
 * Code the host runs in the worker before the plugin's script (both worker kinds): removes
 * network access from the global scope as a second line of defence behind the worker's own
 * limits, and puts the channel on `globalThis`. `send` and `listen` are the worker's own.
 */
export const WORKER_PRELUDE = `
(function (send, listen) {
  var blocked = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport',
    'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'fetchLater'];
  for (var i = 0; i < blocked.length; i++) {
    var o = globalThis;
    while (o) {
      try { if (Object.prototype.hasOwnProperty.call(o, blocked[i])) delete o[blocked[i]]; } catch (e) {}
      try { if (Object.prototype.hasOwnProperty.call(o, blocked[i])) Object.defineProperty(o, blocked[i], { value: undefined }); } catch (e) {}
      o = Object.getPrototypeOf(o);
    }
  }
  var handlers = [];
  listen(function (message) { for (var j = 0; j < handlers.length; j++) handlers[j](message); });
  Object.defineProperty(globalThis, '__lumencartaHost', {
    value: Object.freeze({ send: send, onMessage: function (h) { handlers.push(h); } }),
  });
})`;
