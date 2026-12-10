import { isTerrainElement, sequentialIdGenerator, SplatRaster } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { parsePoolByteArray } from '../src/index';
import { importDungeondraftMap } from '../src/import/dungeondraft-map';

/** A 2 × 1 cell map: the splat is 8 × 4 pixels of 4 bytes (as measured). */
function mapWith(level: Record<string, unknown>, width = 2, height = 1) {
  return JSON.stringify({
    world: {
      format: 3,
      width,
      height,
      levels: { '0': { label: 'Ground floor', walls: [], portals: [], ...level } },
    },
  });
}

function splat(
  width = 2,
  height = 1,
  slots = 4,
  paint: (x: number, y: number) => number[] | null = () => null,
) {
  const w = width * 4;
  const h = height * 4;
  const bytes: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      bytes.push(...(paint(x, y) ?? [255, ...Array<number>(slots - 1).fill(0)]));
  return `PoolByteArray( ${bytes.join(', ')} )`;
}

const terrain = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  expand_slots: false,
  smooth_blending: true,
  texture_1: 'res://textures/terrain/terrain_dirt.png',
  texture_2: 'res://packs/mini0001/textures/terrain/moss.png',
  texture_3: 'res://textures/terrain/terrain_sand.png',
  texture_4: 'res://textures/terrain/terrain_snow.png',
  splat: splat(2, 1, 4, (x, y) =>
    x >= 4 ? [0, 255, 0, 0] : y === 0 && x === 0 ? [100, 0, 154, 0] : null,
  ),
  ...over,
});

describe('import terrain from .dungeondraft_map', () => {
  it('keeps slots and weights exactly, on a Ground layer below Walls', () => {
    const { map, warnings } = importDungeondraftMap(mapWith({ terrain: terrain() }), {
      ids: sequentialIdGenerator('dd'),
    });
    const [ground, walls] = map.floors[0]?.layers ?? [];
    expect([ground?.name, walls?.name]).toEqual(['Ground', 'Walls']);
    const t = ground?.elements.find(isTerrainElement);
    expect(t?.slots).toEqual([
      { builtin: 'terrain-dirt' },
      { pack: 'mini0001', path: 'textures/terrain/moss.png' },
      { builtin: 'terrain-sand' },
      { builtin: 'terrain-rock' }, // snow has no built-in: the slot default
    ]);
    const r = new SplatRaster(2, 1, 4, t?.tiles ?? {});
    expect(Array.from(r.get(0, 0))).toEqual([100, 0, 154, 0]);
    expect(Array.from(r.get(1, 0))).toEqual([255, 0, 0, 0]);
    expect(Array.from(r.get(5, 3))).toEqual([0, 255, 0, 0]);
    expect(warnings.join('\n')).toMatch(/terrain_dirt.png/);
  });

  it('8 slots, sharp blending warning, invalid weights reset, wrong sizes skipped', () => {
    const eight = terrain({
      expand_slots: true,
      smooth_blending: false,
      texture_8: 'res://packs/mini0001/textures/terrain/moss.png',
      splat: splat(2, 1, 8, (x) =>
        x === 1 ? [0, 0, 0, 0, 0, 0, 0, 255] : x === 2 ? [10, 10, 0, 0, 0, 0, 0, 0] : null,
      ),
    });
    const { map, warnings } = importDungeondraftMap(mapWith({ terrain: eight }));
    const t = map.floors[0]?.layers[0]?.elements.find(isTerrainElement);
    expect(t?.slots).toHaveLength(8);
    const r = new SplatRaster(2, 1, 8, t?.tiles ?? {});
    expect(r.get(1, 0)[7]).toBe(255);
    expect(Array.from(r.get(2, 0))).toEqual([255, 0, 0, 0, 0, 0, 0, 0]); // sum 20: not a weight set
    expect(warnings.join('\n')).toMatch(/sharp blending/);

    const broken = importDungeondraftMap(
      mapWith({ terrain: terrain({ splat: 'PoolByteArray( 1, 2 )' }) }),
    );
    expect(broken.map.floors[0]?.layers.map((l) => l.name)).toEqual(['Walls']);
    expect(broken.warnings.join('\n')).toMatch(
      /terrain skipped: its weights have 2 bytes, expected 128/,
    );
    expect(
      importDungeondraftMap(mapWith({ terrain: terrain({ enabled: false }) })).map.floors[0]
        ?.layers,
    ).toHaveLength(1);
  });

  it('an unpainted terrain stores no tiles', () => {
    const { map } = importDungeondraftMap(mapWith({ terrain: terrain({ splat: splat() }) }));
    expect(map.floors[0]?.layers[0]?.elements[0]).toMatchObject({ kind: 'terrain', tiles: {} });
  });
});

describe('import paths from .dungeondraft_map', () => {
  const path = (over: Record<string, unknown> = {}) => ({
    position: 'Vector2( 256, 128 )',
    rotation: 0,
    scale: 'Vector2( 1, 1 )',
    edit_points: 'PoolVector2Array( 0, 0, 128, 0, 128, 128, 128, 128 )',
    smoothness: 1,
    texture: 'res://packs/mini0001/textures/paths/rope.png',
    width: 51,
    loop: false,
    fade_in: false,
    ...over,
  });

  it('makes absolute control points, keeps width, texture and loop', () => {
    const { map, warnings } = importDungeondraftMap(
      mapWith({
        paths: [
          path(),
          path({ loop: true, texture: 'res://textures/paths/stone_12.png', width: 0 }),
        ],
      }),
      { ids: sequentialIdGenerator('dd') },
    );
    const els = map.floors[0]?.layers[0]?.elements ?? [];
    expect(els[0]).toMatchObject({
      kind: 'path',
      points: [
        { x: 256, y: 128 },
        { x: 384, y: 128 },
        { x: 384, y: 256 },
      ],
      closed: false,
      width: 51,
      texture: { pack: 'mini0001', path: 'textures/paths/rope.png' },
    });
    expect(els[1]).toMatchObject({ closed: true, width: null, texture: { builtin: 'path-trail' } });
    expect(warnings.join('\n')).toMatch(/stone_12.png/);
  });

  it('warns about what it does not draw and skips unusable paths', () => {
    const { map, warnings } = importDungeondraftMap(
      mapWith({
        paths: [
          path({ smoothness: 0.5, fade_in: true, rotation: 0.3 }),
          path({ edit_points: 'PoolVector2Array( 0, 0 )' }),
          'x',
        ],
      }),
    );
    expect(map.floors[0]?.layers[0]?.elements).toHaveLength(1);
    expect(warnings).toEqual(
      expect.arrayContaining([
        'Ground floor, path 1: rotation or scale of the path is not applied (not measured yet).',
        'Ground floor, path 1: smoothness 0.5 is drawn as smoothness 1 (only 1 is measured).',
        'Ground floor, path 1: fade_in not supported yet; drawn without.',
        'Ground floor, path 2: fewer points than a path needs, skipped.',
        'Ground floor, path 3: not readable, skipped.',
      ]),
    );
  });
});

describe('parsePoolByteArray', () => {
  it('parses bytes and refuses anything else', () => {
    expect(parsePoolByteArray('PoolByteArray( 0, 255, 7 )')).toEqual(Uint8Array.from([0, 255, 7]));
    expect(parsePoolByteArray('PoolByteArray(  )')).toEqual(new Uint8Array(0));
    expect(parsePoolByteArray('PoolByteArray( 256 )')).toBeUndefined();
    expect(parsePoolByteArray('PoolByteArray( a )')).toBeUndefined();
    expect(parsePoolByteArray('[1]')).toBeUndefined();
    expect(parsePoolByteArray(5)).toBeUndefined();
  });
});
