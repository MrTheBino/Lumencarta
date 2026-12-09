import type { IdGenerator } from './ids';
import type { Floor, Layer, Lighting, MapState, ShadowStyle } from './types';

export interface NewMapOptions {
  readonly name: string;
  readonly widthCells: number;
  readonly heightCells: number;
  readonly cellSizePx: number;
}

/** Defaults for a new map. 256 px per cell follows Q-013 (to be confirmed by measurement). */
export const NEW_MAP_DEFAULTS: NewMapOptions = {
  name: 'Untitled map',
  widthCells: 30,
  heightCells: 20,
  cellSizePx: 256,
};

export function createLayer(id: string, name: string): Layer {
  return { id, name, visible: true, elements: [] };
}

export function createFloor(id: string, name: string, layer: Layer): Floor {
  return { id, name, layers: [layer] };
}

/** A new map with one floor ("Ground floor") holding one layer ("Main"). */
/** Default shadows (Q-041, ADR-0015): tuned on screenshots by the maintainer. */
export const DEFAULT_SHADOWS: ShadowStyle = {
  objects: {
    enabled: true,
    direction: 45,
    distance: 0.08,
    softness: 0.05,
    strength: 0.45,
    color: '000000',
  },
  walls: { enabled: true, width: 0.25, strength: 0.4, color: '000000' },
};

/** Default lighting (ADR-0016): white ambient (no darkening), baked, weak vision light in Foundry. */
export const DEFAULT_LIGHTING: Lighting = { ambient: 'ffffff', baked: true, foundry: 'vision' };

export function createMap(options: NewMapOptions, ids: IdGenerator): MapState {
  return {
    id: ids(),
    name: options.name,
    widthCells: options.widthCells,
    heightCells: options.heightCells,
    cellSizePx: options.cellSizePx,
    floors: [createFloor(ids(), 'Ground floor', createLayer(ids(), 'Main'))],
    shadows: DEFAULT_SHADOWS,
    lighting: DEFAULT_LIGHTING,
  };
}
