import type { IdGenerator } from './ids';
import type { Floor, Layer, MapState } from './types';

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
export function createMap(options: NewMapOptions, ids: IdGenerator): MapState {
  return {
    id: ids(),
    name: options.name,
    widthCells: options.widthCells,
    heightCells: options.heightCells,
    cellSizePx: options.cellSizePx,
    floors: [createFloor(ids(), 'Ground floor', createLayer(ids(), 'Main'))],
  };
}
