import type { Invocation, MapState } from '@lumencarta/core';

/** The commands that act on a layer itself; they stay possible on locked layers (to unlock it). */
const LAYER_COMMANDS = new Set([
  'layer.setLocked',
  'layer.setVisible',
  'layer.rename',
  'layer.move',
  'layer.add',
]);

function layerIds(map: MapState): Map<string, { id: string; name: string; locked: boolean }> {
  const byId = new Map<string, { id: string; name: string; locked: boolean }>();
  for (const floor of map.floors)
    for (const layer of floor.layers) {
      const info = { id: layer.id, name: layer.name, locked: layer.locked === true };
      byId.set(layer.id, info);
      for (const element of layer.elements) byId.set(element.id, info);
    }
  return byId;
}

/** IDs a command names: its layer(s) and the elements it changes. */
function namedIds(params: unknown): string[] {
  if (typeof params !== 'object' || params === null) return [];
  const p = params as Record<string, unknown>;
  const ids: string[] = [];
  for (const key of ['layerId', 'id', 'targetLayerId'])
    if (typeof p[key] === 'string') ids.push(p[key]);
  for (const value of Object.values(p)) {
    if (!Array.isArray(value)) continue;
    // Lists of IDs (`ids`, `remove`) and lists of changes or patches (`lights`, `patches`).
    for (const item of value as unknown[])
      if (typeof item === 'string') ids.push(item);
      else ids.push(...namedIds(item));
  }
  return ids;
}

/**
 * The name of a locked layer that a change by hand would touch, or null (UI-2: a lock binds only
 * the editor's tools and selection; MCP and plugins go through the session directly).
 */
export function lockedLayerHit(map: MapState, invocation: Invocation): string | null {
  if (LAYER_COMMANDS.has(invocation.type)) return null;
  const byId = layerIds(map);
  for (const id of namedIds(invocation.params)) {
    const layer = byId.get(id);
    if (layer?.locked) return layer.name;
  }
  return null;
}
