import { sequentialIdGenerator } from '@lumencarta/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toDd2vtt } from '../src/index';
import { DungeondraftImportError, importDungeondraftMap } from '../src/import/dungeondraft-map';

/**
 * A hand-written `.dungeondraft_map` with the structure measured in docs/behavior (walls with
 * portals on them). Texture paths point to the public mini test pack or DungeonDraft built-ins;
 * no purchased content.
 */
function ddMap(levelExtra: Record<string, unknown> = {}, walls?: unknown[]) {
  return {
    header: { creation_build: '1.2.0.1' },
    world: {
      format: 3,
      width: 12,
      height: 8,
      levels: {
        '0': {
          label: 'Ground',
          walls: walls ?? [
            {
              points: 'PoolVector2Array( 256, 256, 1792, 256, 1792, 1280, 256, 1280 )',
              texture: 'res://packs/mini0001/textures/walls/mini_wall.png',
              color: 'ff726e65',
              loop: true,
              joint: 1,
              portals: [
                {
                  position: 'Vector2( 1152, 256 )',
                  scale: 'Vector2( 1, 1 )',
                  texture: 'res://textures/portals/door_06.png',
                  radius: 128,
                  point_index: 0,
                  wall_distance: 0.583333,
                  closed: true,
                },
                {
                  position: 'Vector2( 1792, 768 )',
                  scale: 'Vector2( 1, 1 )',
                  texture: 'res://textures/portals/door_19.png',
                  radius: 380,
                  point_index: 1,
                  wall_distance: 1.5,
                  closed: false,
                },
                {
                  position: 'Vector2( 896, 1280 )',
                  scale: 'Vector2( 1, 1 )',
                  texture: 'res://packs/mini0001/textures/portals/Mini_Window_01.png',
                  radius: 128,
                  point_index: 2,
                  wall_distance: 2.583333,
                  closed: true,
                },
              ],
            },
            {
              points: 'PoolVector2Array( 2560, 256, 2560, 256, 2816, 512, 3072, 256 )',
              texture: 'res://textures/walls/battlements.png',
              loop: false,
              portals: [],
            },
          ],
          portals: [],
          ...levelExtra,
        },
      },
    },
  };
}

const ids = () => sequentialIdGenerator('dd');

describe('importDungeondraftMap', () => {
  it('imports walls and portals and exports the same dd2vtt as DungeonDraft', () => {
    const { map, warnings } = importDungeondraftMap(JSON.stringify(ddMap()), {
      name: 'Test',
      ids: ids(),
    });
    expect(map).toMatchObject({ name: 'Test', widthCells: 12, heightCells: 8, cellSizePx: 256 });
    const [floor] = map.floors;
    expect(floor?.name).toBe('Ground');
    const elements = floor?.layers[0]?.elements ?? [];
    expect(elements.map((e) => e.kind)).toEqual(['wall', 'portal', 'portal', 'portal', 'wall']);
    expect(elements[0]).toMatchObject({
      closed: true,
      wall: { pack: 'mini0001', path: 'textures/walls/mini_wall.png' },
    });
    expect(elements[1]).toMatchObject({
      portal: 'door',
      at: 896,
      width: 256,
      state: 'closed',
      texture: { builtin: 'door-wood' },
    });
    expect(elements[2]).toMatchObject({
      portal: 'door',
      at: 2048,
      width: 760,
      state: 'open',
      bakeState: 'open',
    });
    expect(elements[3]).toMatchObject({
      portal: 'window',
      texture: { pack: 'mini0001', path: 'textures/portals/Mini_Window_01.png' },
    });
    // The repeated point is dropped; the built-in wall texture is replaced.
    expect(elements[4]).toMatchObject({ closed: false, wall: { builtin: 'wall-stone' } });
    expect(elements[4]?.['points']).toHaveLength(3);
    expect(warnings).toEqual([
      "DungeonDraft's own textures are replaced by Lumencarta's built-ins: textures/portals/door_06.png, textures/portals/door_19.png, textures/walls/battlements.png.",
    ]);

    const file = toDd2vtt(map);
    expect(file.portals.map((p) => [p.position, p.bounds, p.rotation, p.closed])).toEqual([
      [
        { x: 4.5, y: 1 },
        [
          { x: 4, y: 1 },
          { x: 5, y: 1 },
        ],
        0,
        true,
      ],
      [
        { x: 7, y: 3 },
        [
          { x: 7, y: 1.515625 },
          { x: 7, y: 4.484375 },
        ],
        1.570796,
        false,
      ],
      [
        { x: 3.5, y: 5 },
        [
          { x: 4, y: 5 },
          { x: 3, y: 5 },
        ],
        3.141593,
        true,
      ],
    ]);
  });

  it('reports what it skips', () => {
    const bad = [
      'not a wall',
      { points: 'PoolVector2Array( 1, 1 )', loop: false },
      {
        points: 'PoolVector2Array( 0, 0, 512, 0 )',
        loop: false,
        portals: [
          { wall_distance: 5, radius: 128 },
          { wall_distance: 0.5, radius: 0 },
          'x',
          { wall_distance: 0.5, radius: 64, scale: 'Vector2( -1, 1 )', closed: true },
          { wall_distance: 0.25, radius: 32, position: 'Vector2( 9, 9 )', point_index: 3 },
        ],
      },
    ];
    const { map, warnings } = importDungeondraftMap(
      JSON.stringify(ddMap({ portals: [{}], objects: [{}], lights: [{}] }, bad)),
      { ids: ids() },
    );
    expect(map.name).toBe('Imported map');
    const kept = map.floors[0]?.layers[0]?.elements ?? [];
    expect(kept.map((e) => e.kind)).toEqual(['wall', 'portal', 'portal']);
    // Without a usable position, wall_distance is the fallback: 0.5 and 0.25 of the 512 segment.
    expect(kept.slice(1).map((e) => e['at'])).toEqual([256, 128]);
    expect(warnings).toEqual([
      'Ground, wall 1: not readable, skipped.',
      'Ground, wall 2: fewer than 2 points, skipped.',
      'Ground, wall 3, portal 1: position or width not readable, skipped.',
      'Ground, wall 3, portal 2: position or width not readable, skipped.',
      'Ground, wall 3, portal 3: position or width not readable, skipped.',
      'Ground, wall 3, portal 4: scale -1×1 is drawn at 1×1.',
      'Ground: 1 free-standing portal(s) skipped (not supported yet).',
      'Ground: 1 object(s) not readable; skipped.',
      'Ground: 1 light(s) not readable; skipped.',
    ]);
  });

  // The light fields as measured in dungeondraft-lights.md (the `licht` sample's values).
  it('imports lights on a layer "Lights" on top, with their textures, and the ambient light', () => {
    const lights = [
      {
        position: 'Vector2( 964, 650 )',
        rotation: 0,
        range: 5,
        intensity: 1,
        color: 'ffeccd8b',
        texture: 'res://textures/lights/soft.png',
        shadows: true,
      },
      {
        position: 'Vector2( 3248, 666 )',
        rotation: 0,
        range: 3.3,
        intensity: 2,
        color: 'ff80beff',
        texture: 'res://packs/FA35OB01/textures/lights/Circle_A.png',
        shadows: false,
      },
      {
        position: 'Vector2( 848, 2914 )',
        rotation: -3.141593,
        range: 5,
        intensity: 1,
        color: '804dd569',
        texture: 'res://textures/lights/fragments.png',
        shadows: true,
      },
    ];
    const { map, warnings } = importDungeondraftMap(
      JSON.stringify(
        ddMap({ lights, environment: { baked_lighting: true, ambient_light: 'ff4d4d4d' } }),
      ),
      { ids: ids() },
    );
    const layers = map.floors[0]?.layers ?? [];
    expect(layers.at(-1)?.name).toBe('Lights');
    expect(layers.at(-1)?.elements).toEqual([
      expect.objectContaining({
        kind: 'light',
        x: 964,
        y: 650,
        range: 5,
        intensity: 1,
        color: 'eccd8b',
        texture: { builtin: 'light-soft' },
        rotation: 0,
        shadows: true,
        bake: true,
        export: true,
      }),
      expect.objectContaining({
        x: 3248,
        intensity: 2,
        texture: { pack: 'FA35OB01', path: 'textures/lights/Circle_A.png' },
        shadows: false,
      }),
      expect.objectContaining({
        color: '4dd569',
        rotation: -180,
        texture: { builtin: 'light-soft' },
      }),
    ]);
    expect(map.lighting).toEqual({ ambient: '4d4d4d', baked: true, foundry: 'vision' });
    expect(warnings).toEqual(
      expect.arrayContaining([
        "Ground: 1 rotated light(s): DungeonDraft's light rotation is not measured yet; converted like object rotation.",
        'Ground: 1 light colour(s) have transparency, which Lumencarta ignores.',
        expect.stringContaining('textures/lights/fragments.png'),
      ]),
    );
    // dd2vtt writes them back as DungeonDraft does.
    expect(toDd2vtt(map).lights[0]).toEqual({
      position: { x: 3.765625, y: 2.539063 },
      range: 5,
      intensity: 1,
      color: 'ffeccd8b',
      shadows: true,
    });
  });

  it('imports block_light of objects as blocksLight', () => {
    const object = (block: boolean) => ({
      position: 'Vector2( 512, 512 )',
      rotation: 0,
      scale: 'Vector2( 1, 1 )',
      mirror: false,
      layer: 100,
      texture: 'res://packs/mini0001/textures/objects/crate_1x1.png',
      block_light: block,
    });
    const { map } = importDungeondraftMap(
      JSON.stringify(ddMap({ objects: [object(true), object(false)] })),
      { ids: ids() },
    );
    const assets = (map.floors[0]?.layers ?? [])
      .flatMap((l) => l.elements)
      .filter((e) => e.kind === 'asset');
    expect(assets.map((a) => a['blocksLight'])).toEqual([true, undefined]);
  });

  it("keeps the first level's ambient light and says so when others differ; default without one", () => {
    const source = ddMap();
    const level = source.world.levels['0'];
    const twoLevels = {
      ...source,
      world: {
        ...source.world,
        levels: {
          '0': { ...level, environment: { baked_lighting: false, ambient_light: 'ff808080' } },
          '1': {
            ...level,
            label: 'Up',
            environment: { baked_lighting: true, ambient_light: 'ffffffff' },
          },
        },
      },
    };
    const { map, warnings } = importDungeondraftMap(JSON.stringify(twoLevels), { ids: ids() });
    expect(map.lighting).toEqual({ ambient: '808080', baked: false, foundry: 'vision' });
    expect(warnings).toContainEqual(expect.stringContaining('Up: its ambient light differs'));
    expect(importDungeondraftMap(JSON.stringify(ddMap()), { ids: ids() }).map.lighting).toEqual({
      ambient: 'ffffff',
      baked: true,
      foundry: 'vision',
    });
  });

  it('turns levels into floors in level order', () => {
    const source = ddMap();
    const level = source.world.levels['0'];
    const text = JSON.stringify({
      ...source,
      world: { ...source.world, levels: { '1': { ...level, label: '' }, '0': level, '2': 7 } },
    });
    const { map, warnings } = importDungeondraftMap(text, { ids: ids() });
    expect(map.floors.map((f) => f.name)).toEqual(['Ground', 'Level 1']);
    expect(warnings).toContain('Level 2 is not readable and was skipped.');
  });

  it('refuses files that are not DungeonDraft maps, with a clear message', () => {
    const cases: [string, RegExp][] = [
      ['{', /not valid JSON/],
      ['[]', /no "world.levels"/],
      [JSON.stringify({ world: { levels: {}, width: 0, height: 8 } }), /map size/],
      [JSON.stringify({ world: { levels: {}, width: 4, height: 4 } }), /no readable level/],
    ];
    for (const [text, message] of cases) {
      expect(() => importDungeondraftMap(text)).toThrow(DungeondraftImportError);
      expect(() => importDungeondraftMap(text)).toThrow(message);
    }
  });

  it('never crashes on corrupt input: it imports or raises DungeondraftImportError', () => {
    const base = JSON.stringify(ddMap());
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: base.length - 1 }),
        fc.string({ maxLength: 4 }),
        (at, insert) => {
          const text = base.slice(0, at) + insert + base.slice(at + 1);
          try {
            importDungeondraftMap(text);
          } catch (error) {
            expect(error).toBeInstanceOf(DungeondraftImportError);
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});
