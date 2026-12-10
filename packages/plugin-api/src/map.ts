/**
 * The map model as plugins see it, and helpers to read and change it without mutating it.
 * Coordinates are map pixels; `cellSizePx` pixels make one grid cell.
 */
import type {
  AssetElement,
  Element,
  Floor,
  Layer,
  LightElement,
  MapState,
  PortalElement,
  RoomElement,
  TextureRef,
  WallElement,
} from '@lumencarta/core';

export type {
  AssetElement,
  Element,
  Floor,
  Layer,
  LightElement,
  MapState,
  PortalElement,
  RoomElement,
  TextureRef,
  WallElement,
};
export type { Area, Point, Polygon, Ring } from '@lumencarta/geometry';
export {
  areaOf,
  intersectAreas,
  offsetArea,
  pointInArea,
  pointInRing,
  polygonArea,
  rectangle,
  subtractArea,
  unionAreas,
} from '@lumencarta/geometry';

/** Every layer of the map with the ID of its floor, bottom floor first. */
export function allLayers(map: MapState): { floorId: string; layer: Layer }[] {
  return map.floors.flatMap((floor: Floor) =>
    floor.layers.map((layer) => ({ floorId: floor.id, layer })),
  );
}

/** The layer with this ID, or undefined. */
export function findLayer(map: MapState, layerId: string): Layer | undefined {
  return allLayers(map).find((l) => l.layer.id === layerId)?.layer;
}

/** All elements of one kind (e.g. `room`, `light`, `asset`) on all layers, in draw order. */
export function elementsOfKind(map: MapState, kind: string): Element[] {
  return allLayers(map).flatMap(({ layer }) => layer.elements.filter((e) => e.kind === kind));
}

/** All rooms of the map (their floor areas are in `polygons`, map pixels). */
export function rooms(map: MapState): RoomElement[] {
  return elementsOfKind(map, 'room') as RoomElement[];
}

/** A copy of the map with the elements of one layer replaced. Throws if there is no such layer. */
export function withLayerElements(
  map: MapState,
  layerId: string,
  elements: readonly Element[],
): MapState {
  if (!findLayer(map, layerId)) throw new Error(`No layer with ID "${layerId}".`);
  return {
    ...map,
    floors: map.floors.map((floor) => ({
      ...floor,
      layers: floor.layers.map((layer) => (layer.id === layerId ? { ...layer, elements } : layer)),
    })),
  };
}

/** A copy of the map with elements added on top of a layer. */
export function addElements(
  map: MapState,
  layerId: string,
  elements: readonly Element[],
): MapState {
  const layer = findLayer(map, layerId);
  if (!layer) throw new Error(`No layer with ID "${layerId}".`);
  return withLayerElements(map, layerId, [...layer.elements, ...elements]);
}

/** The centre of grid cell (column, row) in map pixels. */
export function cellCentre(map: MapState, column: number, row: number): { x: number; y: number } {
  return { x: (column + 0.5) * map.cellSizePx, y: (row + 0.5) * map.cellSizePx };
}

/**
 * A repeatable random number generator (mulberry32): the same seed gives the same numbers, so a
 * generator called with a seed gives the same map again. Returns numbers in [0, 1).
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
