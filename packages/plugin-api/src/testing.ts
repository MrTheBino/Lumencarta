/**
 * Helpers for a plugin's own tests (Vitest or any runner): build maps with Lumencarta's
 * built-in commands and run the plugin's commands the way the host does, including the check
 * that turns the result into one undo step.
 */
import {
  applyInvocation,
  createBuiltinRegistry,
  createExampleMap,
  pluginResultPatch,
  type MapState,
} from '@lumencarta/core';
import type { PluginContext, PluginDefinition } from './define';

const registry = createBuiltinRegistry();

/** The map MCP examples refer to: floor `id-2` with layers `id-3`, `id-4`, and a few elements. */
export function exampleMap(): MapState {
  return createExampleMap();
}

/** Applies a built-in command (as in the MCP tools, by its type, e.g. `room.add`). */
export function applyBuiltin(map: MapState, type: string, params: unknown): MapState {
  const outcome = applyInvocation(registry, map, { type, params });
  if (!outcome.ok) throw new Error(`${type} failed: ${outcome.error.message}`);
  return outcome.state;
}

/** A context without granted permissions; pass `files` to simulate granted file access. */
export function testContext(options: Partial<PluginContext> = {}): PluginContext {
  let next = 1;
  const refuse = (): Promise<never> =>
    Promise.reject(new Error('File access is not granted in this test context.'));
  return {
    files: { read: refuse, write: refuse },
    log: () => undefined,
    newId: () => `test-${String(next++)}`,
    ...options,
  };
}

/**
 * Runs a command of the plugin like the host does: parses the parameters, runs it on a copy of
 * the map, and checks the result (only elements changed, every element valid). Throws with the
 * host's message if the host would refuse the result.
 */
export async function runCommand(
  plugin: PluginDefinition,
  name: string,
  map: MapState,
  params: unknown,
  context: PluginContext = testContext(),
): Promise<MapState> {
  const command = plugin.commands?.find((c) => c.name === name);
  if (!command) throw new Error(`The plugin has no command "${name}".`);
  const result = await command.run(structuredClone(map), command.params.parse(params), context);
  const patch = pluginResultPatch(map, structuredClone(result), registry);
  if (!patch.ok) throw new Error(patch.message);
  return result;
}

/** Runs an exporter of the plugin; returns the file text. */
export async function runExporter(
  plugin: PluginDefinition,
  name: string,
  map: MapState,
  params: unknown,
  context: PluginContext = testContext(),
): Promise<string> {
  const exporter = plugin.exporters?.find((c) => c.name === name);
  if (!exporter) throw new Error(`The plugin has no exporter "${name}".`);
  const text = await exporter.run(structuredClone(map), exporter.params.parse(params), context);
  if (typeof text !== 'string') throw new Error('The exporter must return text.');
  return text;
}
