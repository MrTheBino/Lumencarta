import { describe, expect, it } from 'vitest';
import { serializeDd2vtt, toDd2vtt, type Dd2vttPoint } from '../src/index';
import { build, exportTestMap, freshMap } from './helpers';

/** The rectangular room of DungeonDraft's 12×8 test map, rebuilt with our commands. */
function ddTestRoom() {
  return build(freshMap(12, 8), [
    [
      'room.add',
      {
        id: 'room',
        layerId: 'id-3',
        shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
      },
    ],
    ['door.place', { id: 'top', layerId: 'id-3', near: { x: 4.5, y: 1 }, width: 1 }],
    ['window.place', { id: 'right', layerId: 'id-3', near: { x: 7, y: 3 }, width: 760 / 256 }],
    ['door.place', { id: 'bottom', layerId: 'id-3', near: { x: 3.5, y: 5 }, width: 1 }],
  ]);
}

const key = (line: readonly Dd2vttPoint[]) => JSON.stringify(line);

describe('toDd2vtt', () => {
  it('matches DungeonDraft for the rectangular room of the 12×8 test map', () => {
    // Values measured in DungeonDraft's export (docs/behavior/dungeondraft-dd2vtt.md).
    const dd = {
      walls: [
        [
          { x: 3, y: 5 },
          { x: 1, y: 5 },
          { x: 1, y: 1 },
          { x: 4, y: 1 },
        ],
        [
          { x: 5, y: 1 },
          { x: 7, y: 1 },
          { x: 7, y: 1.515625 },
        ],
        [
          { x: 7, y: 4.484375 },
          { x: 7, y: 5 },
          { x: 4, y: 5 },
        ],
      ],
      portals: [
        {
          position: { x: 4.5, y: 1 },
          bounds: [
            { x: 4, y: 1 },
            { x: 5, y: 1 },
          ],
          rotation: 0,
          closed: true,
          freestanding: false,
        },
        {
          position: { x: 7, y: 3 },
          bounds: [
            { x: 7, y: 1.515625 },
            { x: 7, y: 4.484375 },
          ],
          rotation: 1.570796,
          closed: true,
          freestanding: false,
        },
        {
          position: { x: 3.5, y: 5 },
          bounds: [
            { x: 4, y: 5 },
            { x: 3, y: 5 },
          ],
          rotation: 3.141593,
          closed: true,
          freestanding: false,
        },
      ],
    };
    const file = toDd2vtt(ddTestRoom());
    expect(file.resolution).toEqual({
      map_origin: { x: 0, y: 0 },
      map_size: { x: 12, y: 8 },
      pixels_per_grid: 256,
    });
    expect(file.line_of_sight.map(key).sort()).toEqual(dd.walls.map(key).sort());
    const byX = (a: { position: Dd2vttPoint }, b: { position: Dd2vttPoint }) =>
      a.position.x - b.position.x;
    expect([...file.portals].sort(byX)).toEqual([...dd.portals].sort(byX));
  });

  it('repeats the first point of a closed wall without portals and writes cells', () => {
    const map = build(freshMap(), [
      [
        'wall.draw',
        {
          id: 'w',
          layerId: 'id-3',
          closed: true,
          points: [
            { x: 1, y: 1 },
            { x: 2, y: 1 },
            { x: 2, y: 2.5 },
          ],
        },
      ],
    ]);
    expect(toDd2vtt(map).line_of_sight).toEqual([
      [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2.5 },
        { x: 1, y: 1 },
      ],
    ]);
  });

  it('keeps secret doors as walls and writes open doors as open portals', () => {
    const file = toDd2vtt(exportTestMap());
    // door-a, window-a, door-b, door-c; secret-a is not a portal.
    expect(file.portals).toHaveLength(4);
    expect(file.portals.filter((p) => !p.closed)).toHaveLength(1);
    // The secret door's wall (left side of room-a, x = 1) is uncut.
    const left = file.line_of_sight.find((l) => l.some((p) => p.x === 1 && p.y === 3));
    expect(left).toBeUndefined(); // no point at the secret door …
    expect(
      file.line_of_sight.some(
        (l) => l.some((p) => p.x === 1 && p.y === 1) && l.some((p) => p.x === 1 && p.y === 5),
      ),
    ).toBe(true);
  });

  it('exports only visible layers of the chosen floor', () => {
    let map = exportTestMap();
    map = build(map, [['layer.setVisible', { id: 'id-3', visible: false }]]);
    const file = toDd2vtt(map);
    expect(file.line_of_sight).toEqual([]);
    expect(file.portals).toEqual([]);
    const other = build(freshMap(), [
      ['floor.add', { id: 'up', name: 'Upper', layerId: 'up-main' }],
    ]);
    expect(toDd2vtt(other, { floorId: 'up' }).line_of_sight).toEqual([]);
    expect(() => toDd2vtt(other, { floorId: 'nope' })).toThrow(/Floor "nope" does not exist/);
  });

  it('converts pixels to cells for any cell size and writes the image', () => {
    const map = build(freshMap(), [
      ['map.setProperties', { cellSizePx: 100 }],
      [
        'wall.draw',
        {
          id: 'w',
          layerId: 'id-3',
          points: [
            { x: 1, y: 1 },
            { x: 3, y: 2 },
          ],
        },
      ],
    ]);
    const file = toDd2vtt(map, { pixelsPerGrid: 140, png: new Uint8Array([1, 2, 3]) });
    expect(file.line_of_sight).toEqual([
      [
        { x: 1, y: 1 },
        { x: 3, y: 2 },
      ],
    ]);
    expect(file.resolution.pixels_per_grid).toBe(140);
    expect(file.image).toBe('AQID');
    expect(toDd2vtt(map).image).toBe('');
    expect(toDd2vtt(map).resolution.pixels_per_grid).toBe(100);
  });

  // DungeonDraft writes lights as position (cells), range, intensity, colour aarrggbb and shadows
  // (dungeondraft-lights.md, measured on its own dd2vtt exports).
  it('writes the lights of the visible layers that are exported, as DungeonDraft does', () => {
    const map = build(freshMap(), [
      ['light.add', { id: 'a', layerId: 'id-3', x: 892, y: 1267.2, range: 3.3, color: '4dd569' }],
      ['light.add', { id: 'b', layerId: 'id-3', x: 256, y: 256, intensity: 2, shadows: false }],
      ['light.add', { id: 'off', layerId: 'id-3', x: 0, y: 0, export: false }],
      ['layer.add', { id: 'hidden', floorId: 'id-2', name: 'Hidden' }],
      ['light.add', { id: 'h', layerId: 'hidden', x: 0, y: 0 }],
      ['layer.setVisible', { id: 'hidden', visible: false }],
    ]);
    const file = toDd2vtt(map);
    expect(file.lights).toEqual([
      {
        position: { x: 3.484375, y: 4.95 },
        range: 3.3,
        intensity: 1,
        color: 'ff4dd569',
        shadows: true,
      },
      { position: { x: 1, y: 1 }, range: 5, intensity: 2, color: 'ffffe6b4', shadows: false },
    ]);
    // Full Foundry light (Q-060): ten times the intensity; positions and the rest unchanged.
    const full = toDd2vtt(build(map, [['map.setLighting', { foundry: 'full' }]]));
    expect(full.lights.map((l) => l.intensity)).toEqual([10, 20]);
  });

  it('writes the environment from the map lighting and the image variant', () => {
    const map = build(freshMap(), [['map.setLighting', { ambient: '4d4d4d' }]]);
    expect(toDd2vtt(map).environment).toEqual({ baked_lighting: true, ambient_light: 'ff4d4d4d' });
    expect(toDd2vtt(map, { light: false }).environment).toEqual({
      baked_lighting: false,
      ambient_light: 'ff4d4d4d',
    });
    expect(toDd2vtt(map, { ambient: 'ffffff' }).environment.ambient_light).toBe('ffffffff');
    const unbaked = build(map, [['map.setLighting', { baked: false }]]);
    expect(toDd2vtt(unbaked).environment.baked_lighting).toBe(false);
    expect(toDd2vtt(freshMap()).environment).toEqual({
      baked_lighting: true,
      ambient_light: 'ffffffff',
    });
  });

  it('serializes with the keys in DungeonDraft order', () => {
    const text = serializeDd2vtt(toDd2vtt(freshMap()));
    expect(Object.keys(JSON.parse(text) as object)).toEqual([
      'format',
      'resolution',
      'line_of_sight',
      'objects_line_of_sight',
      'portals',
      'environment',
      'lights',
      'image',
    ]);
  });
});
