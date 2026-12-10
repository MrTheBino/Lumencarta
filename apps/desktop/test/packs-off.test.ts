import {
  applyInvocation,
  createBuiltinRegistry,
  createExampleMap,
  type MapState,
} from '@lumencarta/core';
import type { PackStatus } from '@lumencarta/ddpack';
import { describe, expect, it } from 'vitest';
import { packsOff, type PackSummary } from '../src/editor/packs';

const registry = createBuiltinRegistry();
function run(map: MapState, type: string, params: unknown): MapState {
  const outcome = applyInvocation(registry, map, { type, params });
  if (!outcome.ok) throw new Error(outcome.error.message);
  return outcome.state;
}

const loaded = (id: string) =>
  ({ status: 'loaded', fileName: `${id}.pack`, pack: { info: { id } } }) as unknown as PackStatus;
const summary = (id: string, name: string) => ({ id, name }) as PackSummary;

describe('packsOff', () => {
  it('lists packs the elements use that are off for the map or not installed', () => {
    let map = createExampleMap();
    map = run(map, 'asset.place', {
      layerId: 'id-3',
      id: 'a1',
      pack: 'off01',
      path: 'textures/objects/crate.png',
      x: 1,
      y: 1,
    });
    map = run(map, 'room.add', {
      layerId: 'id-3',
      id: 'r2',
      shape: { type: 'rectangle', x: 20, y: 10, width: 2, height: 2 },
      wall: { pack: 'gone01', path: 'textures/walls/w.png' },
      floor: { pack: 'off01', path: 'textures/tilesets/f.png' },
    });
    map = run(map, 'asset.place', {
      layerId: 'id-3',
      id: 'a2',
      pack: 'on01',
      path: 'textures/objects/barrel.png',
      x: 2,
      y: 2,
    });
    const result = packsOff(map, {
      statuses: [loaded('on01')],
      summaries: [summary('off01', 'Off Pack'), summary('on01', 'On Pack')],
      has: (id) => id !== 'gone01',
    });
    expect(result).toEqual(
      expect.arrayContaining([
        { id: 'off01', name: 'Off Pack', reason: 'off', elements: 2 },
        { id: 'gone01', name: 'gone01', reason: 'missing', elements: 1 },
      ]),
    );
    expect(result.some((p) => p.id === 'on01')).toBe(false);
  });
});
