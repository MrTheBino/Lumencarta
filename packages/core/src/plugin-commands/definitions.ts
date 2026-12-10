import type { z } from 'zod';
import type { MapState } from '../model/types';

/** A failure reported by a plugin or its host (sandbox, permission, timeout). */
export interface PluginError {
  readonly code:
    'plugin_failed' | 'plugin_timeout' | 'permission_denied' | 'invalid_params' | 'invalid_result';
  readonly message: string;
}

export type PluginRunResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: PluginError };

interface PluginEntry {
  /** Namespaced type, `<plugin id>.<name>`, e.g. `random-traps.scatter`. */
  readonly type: string;
  /** MCP tool name, `<plugin id with _>_<name>`, e.g. `random_traps_scatter`. */
  readonly mcpName: string;
  readonly title: string;
  readonly description: string;
  /** Parameters as declared by the plugin (converted from its JSON Schema). */
  readonly params: z.ZodObject;
  /** A valid call on the map from `createExampleMap()`. */
  readonly example: Record<string, unknown>;
  readonly pluginId: string;
}

/**
 * A command of a plugin (ADR-0019). It runs outside the main thread on a copy of the map and
 * returns the new map; the session turns that into one undoable patch and checks it like any
 * command. Unlike `CommandDefinition.apply` it is asynchronous.
 */
export interface PluginCommandDefinition extends PluginEntry {
  run(map: MapState, params: Record<string, unknown>): Promise<PluginRunResult<MapState>>;
}

/** An exporter of a plugin: turns the map into the text of a file the host writes. */
export interface PluginExporterDefinition extends PluginEntry {
  /** Without the dot, e.g. `json`. */
  readonly fileExtension: string;
  run(map: MapState, params: Record<string, unknown>): Promise<PluginRunResult<string>>;
}
