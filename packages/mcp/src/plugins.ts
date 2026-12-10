import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ExtensionRegistry } from '@lumencarta/core';
import {
  parseManifest,
  PluginConnection,
  registerPlugin,
  WORKER_PRELUDE,
  type HostMessage,
  type PluginMessage,
  type PluginPort,
  type PluginServices,
} from '@lumencarta/plugin-api/host';
import { configDir } from './settings';

/** The plugin folder: `LUMENCARTA_PLUGINS_DIR`, else `<config>/lumencarta/plugins` (ADR-0019). */
export function pluginsDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env['LUMENCARTA_PLUGINS_DIR'];
  return override !== undefined && override !== '' ? override : join(configDir(env), 'plugins');
}

/** Where the user's permission decisions are stored (shared with the app). */
export function grantsFile(env: NodeJS.ProcessEnv = process.env): string {
  return join(configDir(env), 'plugins.json');
}

/** Permissions the user granted a plugin, from plugins.json; none if the file is missing. */
export async function readGrants(file: string, pluginId: string): Promise<string[]> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return [];
  }
  const decisions = (raw as { permissions?: Record<string, Record<string, unknown>> })
    .permissions?.[pluginId];
  if (typeof decisions !== 'object') return [];
  return Object.entries(decisions)
    .filter(([, decision]) => decision === 'granted')
    .map(([permission]) => permission);
}

/** Plugins the user switched off in the app (plugins.json `disabled`, P11-05). */
export async function readDisabled(file: string): Promise<string[]> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as { disabled?: unknown };
    return Array.isArray(raw.disabled)
      ? raw.disabled.filter((d): d is string => typeof d === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Runs plugin code in a worker_thread under Node's permission model with no permission granted:
 * no files, network, child processes, workers or addons (ADR-0019). It gets an empty environment
 * and its output goes to `log`, never to stdout (that is the MCP protocol stream).
 */
export function nodeWorkerPort(code: string, log: (line: string) => void): PluginPort {
  const source =
    `${WORKER_PRELUDE}(function (m) { require('node:worker_threads').parentPort.postMessage(m); },` +
    ` function (h) { require('node:worker_threads').parentPort.on('message', h); });\n${code}`;
  const worker = new Worker(source, {
    eval: true,
    execArgv: ['--permission'],
    env: {},
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 512 },
  });
  // The server must not stay alive just for an idle plugin.
  worker.unref();
  const forward = (chunk: Buffer): void => {
    for (const line of String(chunk).split('\n')) if (line.trim().length > 0) log(line);
  };
  worker.stdout.on('data', forward);
  worker.stderr.on('data', forward);
  const errorHandlers: ((message: string) => void)[] = [];
  const fail = (message: string): void => {
    for (const handler of errorHandlers) handler(message);
  };
  worker.on('error', (error: unknown) => {
    fail(error instanceof Error ? error.message : String(error));
  });
  worker.on('exit', (code) => {
    fail(`the worker ended (exit code ${String(code)})`);
  });
  return {
    post: (message: HostMessage) => {
      worker.postMessage(message);
    },
    onMessage: (handler) => {
      worker.on('message', (message: PluginMessage) => {
        handler(message);
      });
    },
    onError: (handler) => errorHandlers.push(handler),
    terminate: () => {
      worker.removeAllListeners('exit');
      void worker.terminate();
    },
  };
}

/** What happened to one plugin folder, for `list_plugins`. */
export interface PluginStatus {
  readonly folder: string;
  readonly id: string | null;
  readonly name: string | null;
  readonly version: string | null;
  readonly description: string;
  /** False when the user switched it off in the app: it is not loaded. */
  readonly enabled: boolean;
  /** Permissions the plugin asks for in plugin.json. */
  readonly permissions: readonly string[];
  /** MCP tools of its commands and exporters. */
  readonly tools: readonly string[];
  /** Why it was not loaded; null when it was. */
  readonly error: string | null;
}

export interface LoadPluginsOptions {
  readonly dir: string;
  readonly registry: ExtensionRegistry;
  readonly readFile: (path: string) => Promise<string>;
  readonly writeFile: (path: string, text: string) => Promise<void>;
  readonly granted: (pluginId: string) => Promise<readonly string[]>;
  /** Plugins switched off by the user (not loaded); default none. */
  readonly disabled?: () => Promise<readonly string[]>;
  readonly log: (message: string) => void;
  readonly timeoutMs?: number;
}

/**
 * Loads every plugin folder in `dir` into the registry. A broken plugin is reported and skipped;
 * a missing folder means no plugins.
 */
export async function loadPlugins(options: LoadPluginsOptions): Promise<PluginStatus[]> {
  let folders: string[];
  try {
    folders = (await readdir(options.dir, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  const services: PluginServices = {
    readFile: options.readFile,
    writeFile: options.writeFile,
    granted: options.granted,
    log: (id, message) => {
      options.log(`[plugin ${id}] ${message}`);
    },
  };
  const statuses: PluginStatus[] = [];
  const seen = new Map<string, string>();
  const off = (await options.disabled?.()) ?? [];
  for (const folder of folders) {
    const base = {
      folder,
      id: null,
      name: null,
      version: null,
      description: '',
      enabled: true,
      permissions: [],
      tools: [],
    };
    let manifestText: string;
    try {
      manifestText = await readFile(join(options.dir, folder, 'plugin.json'), 'utf8');
    } catch {
      statuses.push({ ...base, error: 'No plugin.json in this folder.' });
      continue;
    }
    const parsed = parseManifest(manifestText);
    if (!parsed.ok) {
      statuses.push({ ...base, error: parsed.message });
      continue;
    }
    const manifest = parsed.manifest;
    const known = {
      ...base,
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      permissions: manifest.permissions,
    };
    if (off.includes(manifest.id)) {
      statuses.push({ ...known, enabled: false, error: null });
      continue;
    }
    const other = seen.get(manifest.id);
    if (other !== undefined) {
      statuses.push({
        ...known,
        error: `The ID "${manifest.id}" is already used by folder "${other}".`,
      });
      continue;
    }
    let code: string;
    try {
      code = await readFile(join(options.dir, folder, manifest.main), 'utf8');
    } catch {
      statuses.push({ ...known, error: `Cannot read its script "${manifest.main}".` });
      continue;
    }
    const connection = new PluginConnection(
      manifest,
      () =>
        nodeWorkerPort(code, (line) => {
          options.log(`[plugin ${manifest.id}] ${line}`);
        }),
      services,
      options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs },
    );
    const result = await registerPlugin(options.registry, connection);
    connection.close();
    if (!result.ok) {
      statuses.push({ ...known, error: result.message });
      continue;
    }
    seen.set(manifest.id, folder);
    const types = [...result.commands, ...result.exporters];
    const tools = [
      ...options.registry.pluginCommands.list(),
      ...options.registry.pluginExporters.list(),
    ]
      .filter((c) => types.includes(c.type))
      .map((c) => c.mcpName);
    statuses.push({ ...known, tools, error: null });
  }
  return statuses;
}
