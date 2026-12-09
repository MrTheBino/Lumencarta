import { createFloor, createLayer } from '../model/factory';
import type { MapState } from '../model/types';

/**
 * The map every command `example` refers to. Shown to MCP clients so the examples make sense.
 *
 * - `id-1` map "Example map", 30×20 cells, 256 px per cell
 * - `id-2` floor "Ground floor" with layers `id-3` "Main" and `id-4` "Props"
 * - `id-5` floor "Upper floor" with layer `id-6` "Main"
 */
export function createExampleMap(): MapState {
  const ground = createFloor('id-2', 'Ground floor', createLayer('id-3', 'Main'));
  return {
    id: 'id-1',
    name: 'Example map',
    widthCells: 30,
    heightCells: 20,
    cellSizePx: 256,
    floors: [
      { ...ground, layers: [...ground.layers, createLayer('id-4', 'Props')] },
      createFloor('id-5', 'Upper floor', createLayer('id-6', 'Main')),
    ],
  };
}
