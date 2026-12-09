import type { Floor, Id, Layer, MapState } from './types';

export interface FloorLocation {
  readonly floor: Floor;
  readonly floorIndex: number;
}

export interface LayerLocation extends FloorLocation {
  readonly layer: Layer;
  readonly layerIndex: number;
}

export function findFloor(map: MapState, id: Id): FloorLocation | undefined {
  const floorIndex = map.floors.findIndex((f) => f.id === id);
  const floor = map.floors[floorIndex];
  return floor ? { floor, floorIndex } : undefined;
}

export function findLayer(map: MapState, id: Id): LayerLocation | undefined {
  for (const [floorIndex, floor] of map.floors.entries()) {
    const layerIndex = floor.layers.findIndex((l) => l.id === id);
    const layer = floor.layers[layerIndex];
    if (layer) return { floor, floorIndex, layer, layerIndex };
  }
  return undefined;
}

/** True if any floor, layer, element or the map itself already uses `id`. */
export function isIdInUse(map: MapState, id: Id): boolean {
  if (map.id === id) return true;
  return map.floors.some(
    (f) => f.id === id || f.layers.some((l) => l.id === id || l.elements.some((e) => e.id === id)),
  );
}

/** Returns a copy of `items` with `item` inserted at `index` (clamped to the valid range). */
export function insertAt<T>(items: readonly T[], index: number, item: T): T[] {
  const at = Math.max(0, Math.min(index, items.length));
  return [...items.slice(0, at), item, ...items.slice(at)];
}

/** Returns a copy of `items` with the entry at `index` replaced. */
export function replaceAt<T>(items: readonly T[], index: number, item: T): T[] {
  return items.map((existing, i) => (i === index ? item : existing));
}

/** Returns a copy of `items` without the entry at `index`. */
export function removeAt<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}
