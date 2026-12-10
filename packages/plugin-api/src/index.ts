/**
 * @lumencarta/plugin-api — the public, versioned API for Lumencarta plugins (ADR-0019).
 *
 * A plugin is one script that calls `definePlugin` with its commands and exporters. It runs in a
 * sandboxed worker, gets a copy of the map and returns a new one. Everything a plugin may use is
 * exported here; plugins never import other Lumencarta packages.
 * Must run in Node without a window: no PixiJS, no DOM (enforced by dependency-cruiser and tsconfig).
 */
import type { PluginDefinition } from './define';
import { HOST_CHANNEL_KEY, type HostChannel } from './protocol';
import { servePlugin } from './runtime';

export const PACKAGE_NAME = '@lumencarta/plugin-api';

export {
  API_VERSION,
  pluginCommand,
  pluginExporter,
  type PluginCommand,
  type PluginContext,
  type PluginDefinition,
  type PluginExporter,
} from './define';
export { HostCallError } from './runtime';
export { PERMISSIONS, type Permission } from './protocol';
export * from './map';

/** Parameter schemas are written with zod (version 4), re-exported so plugins use the same one. */
export { z } from 'zod';

/**
 * Declares the plugin. Inside a Lumencarta worker it starts answering the host; elsewhere (in
 * the plugin's own tests) it only returns the definition.
 */
export function definePlugin(plugin: PluginDefinition): PluginDefinition {
  const channel = (globalThis as Record<string, unknown>)[HOST_CHANNEL_KEY] as
    HostChannel | undefined;
  if (channel) servePlugin(plugin, channel);
  return plugin;
}
