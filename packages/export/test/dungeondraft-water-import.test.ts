import { isWaterElement } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { importDungeondraftMap } from '../src/import/dungeondraft-map';

const square = (x: number, y: number, size: number) =>
  `PoolVector2Array( ${[x, y, x + size, y, x + size, y + size, x, y + size].join(', ')} )`;
const body = (polygon: string, children: unknown[] = [], over: Record<string, unknown> = {}) => ({
  polygon,
  deep_color: 'ff3aa19a',
  shallow_color: 'ff8bceb0',
  blend_distance: 1.5,
  is_open: false,
  children,
  ...over,
});
const island = (polygon: string, children: unknown[] = []) =>
  body(polygon, children, { deep_color: '00000000', shallow_color: '00000000', blend_distance: 0 });

function importWater(water: unknown) {
  const text = JSON.stringify({
    world: {
      format: 3,
      width: 16,
      height: 16,
      levels: { '0': { label: 'L', walls: [], portals: [], water } },
    },
  });
  return importDungeondraftMap(text);
}

describe('import water from .dungeondraft_map', () => {
  it('lakes, islands as holes, water inside an island, shoreline switch', () => {
    const tree = {
      polygon: 'PoolVector2Array(  )',
      deep_color: '00000000',
      shallow_color: '00000000',
      children: [
        body(square(0, 0, 1024), [island(square(256, 256, 512), [body(square(384, 384, 128))])]),
        body(square(2048, 2048, 512), [], {
          deep_color: 'ff112233',
          shallow_color: 'ff445566',
          blend_distance: 2,
        }),
      ],
    };
    const { map, warnings } = importWater({ disable_border: true, tree });
    const water = map.floors[0]?.layers[0]?.elements.filter(isWaterElement) ?? [];
    expect(water).toHaveLength(3);
    expect(water[0]).toMatchObject({
      deep: '3aa19a',
      shallow: '8bceb0',
      blend: 1.5,
      shoreline: false,
    });
    expect(water[0]?.polygons[0]?.holes).toHaveLength(1);
    expect(water[1]?.polygons[0]?.holes).toHaveLength(0); // the pond on the island
    expect(water[2]).toMatchObject({ deep: '112233', shallow: '445566', blend: 2 });
    expect(warnings).toEqual([]);
    expect(
      importWater({ disable_border: false, tree }).map.floors[0]?.layers[0]?.elements[0],
    ).toMatchObject({
      shoreline: true,
    });
  });

  it('warns about rivers and unreadable bodies; maps without water get none', () => {
    const tree = {
      children: [
        body(square(0, 0, 512), [], { is_open: true }),
        body('PoolVector2Array( 0, 0, 1, 1 )'),
        body(square(0, 0, 512), [], { deep_color: 'blue' }),
        body(square(600, 0, 512), [], { blend_distance: 0 }),
      ],
    };
    const { map, warnings } = importWater({ tree });
    expect(map.floors[0]?.layers[0]?.elements).toHaveLength(1);
    expect(warnings).toEqual([
      'L: open water (rivers) is not supported yet; skipped.',
      'L: a water body without readable colours or outline was skipped.',
      'L: a water body had no blend distance; 1.5 cells is used.',
    ]);
    expect(importWater({ disable_border: false }).map.floors[0]?.layers.map((l) => l.name)).toEqual(
      ['Walls'],
    );
  });
});
