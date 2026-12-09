import { describe, expect, it } from 'vitest';
import { checkInvariants, formatPath } from '../../src/model/invariants';
import {
  createMap,
  DEFAULT_LIGHTING,
  DEFAULT_SHADOWS,
  NEW_MAP_DEFAULTS,
} from '../../src/model/factory';
import { randomIdGenerator, sequentialIdGenerator } from '../../src/model/ids';
import {
  findFloor,
  findLayer,
  insertAt,
  isIdInUse,
  removeAt,
  replaceAt,
} from '../../src/model/queries';
import type { MapState } from '../../src/model/types';

const newMap = (): MapState => createMap(NEW_MAP_DEFAULTS, sequentialIdGenerator());

describe('createMap', () => {
  it('creates a valid map with one floor and one layer', () => {
    const map = newMap();
    expect(map).toEqual({
      id: 'id-1',
      name: 'Untitled map',
      widthCells: 30,
      heightCells: 20,
      cellSizePx: 256,
      floors: [
        {
          id: 'id-2',
          name: 'Ground floor',
          layers: [{ id: 'id-3', name: 'Main', visible: true, elements: [] }],
        },
      ],
      shadows: DEFAULT_SHADOWS,
      lighting: DEFAULT_LIGHTING,
    });
    expect(checkInvariants(map)).toEqual([]);
  });

  it('uses random UUIDs by default', () => {
    expect(randomIdGenerator()).toMatch(/^[0-9a-f-]{36}$/);
    expect(randomIdGenerator()).not.toBe(randomIdGenerator());
  });
});

describe('checkInvariants', () => {
  it('reports schema violations with their path', () => {
    const map = { ...newMap(), widthCells: 0, floors: [] };
    expect(checkInvariants(map)).toEqual([
      'widthCells: Too small: expected number to be >=1',
      'floors: A map needs at least one floor',
    ]);
  });

  it('reports duplicate IDs across floors, layers and elements', () => {
    const map = newMap();
    const floor = map.floors[0];
    if (!floor) throw new Error('fixture');
    const layer = {
      id: 'id-2',
      name: 'Copy',
      visible: true,
      elements: [{ id: 'id-1', kind: 'x' }],
    };
    const broken: MapState = { ...map, floors: [{ ...floor, layers: [...floor.layers, layer] }] };
    expect(checkInvariants(broken)).toEqual([
      'Duplicate ID "id-2" at floors[0].layers[1] (already used at floors[0])',
      'Duplicate ID "id-1" at floors[0].layers[1].elements[0] (already used at map)',
    ]);
  });

  it('formats paths', () => {
    expect(formatPath([])).toBe('(root)');
    expect(formatPath(['floors', 0, 'layers', 2, 'name'])).toBe('floors[0].layers[2].name');
  });
});

describe('queries', () => {
  it('finds floors and layers by ID', () => {
    const map = newMap();
    expect(findFloor(map, 'id-2')?.floorIndex).toBe(0);
    expect(findFloor(map, 'nope')).toBeUndefined();
    expect(findLayer(map, 'id-3')).toMatchObject({ floorIndex: 0, layerIndex: 0 });
    expect(findLayer(map, 'nope')).toBeUndefined();
  });

  it('knows which IDs are in use', () => {
    const map = newMap();
    expect(['id-1', 'id-2', 'id-3'].map((id) => isIdInUse(map, id))).toEqual([true, true, true]);
    expect(isIdInUse(map, 'id-4')).toBe(false);
  });

  it('inserts, replaces and removes without mutating', () => {
    const items = ['a', 'b'] as const;
    expect(insertAt(items, 1, 'x')).toEqual(['a', 'x', 'b']);
    expect(insertAt(items, 99, 'x')).toEqual(['a', 'b', 'x']);
    expect(insertAt(items, -5, 'x')).toEqual(['x', 'a', 'b']);
    expect(replaceAt(items, 0, 'x')).toEqual(['x', 'b']);
    expect(removeAt(items, 0)).toEqual(['b']);
    expect(items).toEqual(['a', 'b']);
  });
});
