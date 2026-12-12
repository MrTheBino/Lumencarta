import { describe, expect, it } from 'vitest';
import { assetColor, isAssetElement } from '../../src/elements/asset';
import { checkElements } from '../../src/elements/validate';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const TINT = { tint: '3c6eb4' };
const on = (m: MapState) => m.floors[0]?.layers[0]?.elements ?? [];
const find = (m: MapState, id: string) => on(m).find((e) => e.id === id);

/** A room with a door, a free wall, a path, a painted floor and an object, all plain. */
function scene(): MapState {
  const layerId = 'id-3';
  const steps: [string, Record<string, unknown>][] = [
    ['room.add', { id: 'room', shape: rect(2, 2, 4, 3) }],
    ['door.place', { id: 'door', near: { x: 4, y: 2 } }],
    [
      'wall.draw',
      {
        id: 'wall',
        points: [
          { x: 9, y: 2 },
          { x: 9, y: 6 },
        ],
      },
    ],
    [
      'path.draw',
      {
        id: 'path',
        points: [
          { x: 1, y: 9 },
          { x: 8, y: 9 },
        ],
      },
    ],
    ['pattern.add', { id: 'floor', shape: rect(11, 2, 3, 3) }],
    [
      'asset.place',
      { id: 'crate', pack: 'mini0001', path: 'textures/objects/crate.png', x: 1, y: 1 },
    ],
  ];
  return steps.reduce((m, [type, p]) => run(m, type, { layerId, ...p }).state, freshMap());
}

describe('colours of every kind (phase 17)', () => {
  const map = scene();

  it.each([
    ['room.setStyle', 'room', 'wallColor'],
    ['room.setStyle', 'room', 'floorColor'],
    ['wall.setStyle', 'wall', 'color'],
    ['portal.setStyle', 'door', 'color'],
    ['path.update', 'path', 'color'],
    ['pattern.setStyle', 'floor', 'color'],
  ])('%s sets and removes the %s %s; undo is exact', (type, id, field) => {
    const color = { ...TINT, tintMode: 'recolor', adjust: { hue: 30, saturation: 0 } };
    const { after, undone } = executeAndUndo(map, type, { id, [field]: color });
    expect(find(after, id)).toEqual({
      ...find(map, id),
      [field]: { ...TINT, tintMode: 'recolor', adjust: { hue: 30 } },
    });
    expect(undone).toEqual(map);
    expect(checkElements(after, registry)).toEqual([]);
    // Changing something else keeps it; null or nothing left removes it.
    expect(run(after, type, { id, [field]: null }).state).toEqual(map);
    expect(run(after, type, { id, [field]: { adjust: { hue: 0 } } }).state).toEqual(map);
    expect(runFailing(map, type, { id, [field]: null }).code).toBe('no_change');
    expect(runFailing(map, type, { id, [field]: { tint: 'blue' } }).code).toBe('invalid_params');
  });

  it('new elements take colours right away', () => {
    const layerId = 'id-3';
    const m = [
      ['room.add', { id: 'r', shape: rect(1, 1, 3, 3), wallColor: TINT, floorColor: TINT }],
      ['window.place', { id: 'w', near: { x: 2, y: 1 }, color: TINT }],
      [
        'wall.draw',
        {
          id: 'l',
          points: [
            { x: 9, y: 2 },
            { x: 9, y: 6 },
          ],
          color: TINT,
        },
      ],
      ['pattern.add', { id: 'f', shape: rect(11, 2, 3, 3), color: TINT }],
    ].reduce(
      (s, [type, p]) => run(s, type as string, { layerId, ...(p as object) }).state,
      freshMap(),
    );
    expect(find(m, 'r')).toMatchObject({ wallColor: TINT, floorColor: TINT });
    for (const id of ['w', 'l', 'f']) expect(find(m, id), id).toMatchObject({ color: TINT });
  });
});

describe('object colours', () => {
  const asset = (m: MapState) => {
    const e = find(m, 'crate');
    if (!e || !isAssetElement(e)) throw new Error('no crate');
    return e;
  };

  it('tint mode and changes; undo is exact', () => {
    const map = scene();
    const change = { ...TINT, tintMode: 'multiply', adjust: { brightness: 0.5, hue: 0 } };
    const { after, undone } = executeAndUndo(map, 'asset.update', {
      assets: [{ id: 'crate', ...change }],
    });
    expect(asset(after)).toMatchObject({
      ...TINT,
      tintMode: 'multiply',
      adjust: { brightness: 0.5 },
    });
    expect(undone).toEqual(map);
    expect(assetColor(asset(after))).toEqual({
      ...TINT,
      tintMode: 'multiply',
      adjust: { brightness: 0.5 },
    });
    // Other changes keep them; without a tint the mode means nothing and goes.
    const turned = run(after, 'asset.update', { assets: [{ id: 'crate', rotation: 5 }] }).state;
    expect(asset(turned)).toMatchObject({ tintMode: 'multiply', adjust: { brightness: 0.5 } });
    const plain = run(after, 'asset.update', {
      assets: [{ id: 'crate', tint: null, adjust: null }],
    }).state;
    expect(plain).toEqual(map);
  });

  it('a gradient takes the place of a tint and the other way round; undo is exact (phase 18)', () => {
    const gradient = [
      { at: 0, color: '101010' },
      { at: 1, color: 'f0e0c0' },
    ];
    const tinted = run(scene(), 'asset.update', {
      assets: [{ id: 'crate', ...TINT, tintMode: 'multiply' }],
    }).state;
    const { after, undone } = executeAndUndo(tinted, 'asset.update', {
      assets: [{ id: 'crate', gradient: [...gradient].reverse() }],
    });
    expect(asset(after)).toMatchObject({ tint: null, gradient });
    expect(asset(after)).not.toHaveProperty('tintMode');
    expect(assetColor(asset(after))).toEqual({ gradient });
    expect(undone).toEqual(tinted);
    expect(checkElements(after, registry)).toEqual([]);
    const back = run(after, 'asset.update', { assets: [{ id: 'crate', ...TINT }] }).state;
    expect(asset(back)).toMatchObject(TINT);
    expect(asset(back)).not.toHaveProperty('gradient');
    const none = run(after, 'asset.update', { assets: [{ id: 'crate', gradient: null }] }).state;
    expect(none).toEqual(scene());
    expect(
      runFailing(scene(), 'asset.update', { assets: [{ id: 'crate', ...TINT, gradient }] }).message,
    ).toMatch(/not both/);
    const placed = { id: 'n', layerId: 'id-3', pack: 'mini0001', path: 'textures/objects/a.png' };
    const at = { ...placed, x: 1, y: 1, gradient };
    expect(executeAndUndo(scene(), 'asset.place', at).undone).toEqual(scene());
    expect(runFailing(scene(), 'asset.place', { ...at, ...TINT }).message).toMatch(/not both/);
  });

  it.each([
    ['room.setStyle', 'room', 'floorColor'],
    ['wall.setStyle', 'wall', 'color'],
    ['path.update', 'path', 'color'],
    ['pattern.setStyle', 'floor', 'color'],
  ])('%s takes a gradient; undo is exact', (type, id, field) => {
    const gradient = [
      { at: 0, color: '101010' },
      { at: 1, color: 'f0e0c0' },
    ];
    const { after, undone } = executeAndUndo(scene(), type, { id, [field]: { gradient } });
    expect(find(after, id)).toMatchObject({ [field]: { gradient } });
    expect(undone).toEqual(scene());
  });

  it('a plain tint replaces the colours, as in older maps', () => {
    const m = run(scene(), 'asset.update', { assets: [{ id: 'crate', ...TINT }] }).state;
    expect(asset(m)).not.toHaveProperty('tintMode');
    expect(assetColor(asset(m))).toEqual({ ...TINT, tintMode: 'recolor' });
    expect(assetColor(asset(scene()))).toBeUndefined();
  });
});

describe('merging', () => {
  const layerId = 'id-3';

  it('a room that another merges into keeps its colours, posts and wall shadow', () => {
    // Regression: posts and the wall shadow setting were lost.
    let m = run(freshMap(), 'room.add', { id: 'a', layerId, shape: rect(1, 1, 3, 3) }).state;
    const style = {
      wallColor: TINT,
      wallShadow: 'none',
      posts: { texture: { builtin: 'post-wood' }, size: 0.4 },
    };
    m = run(m, 'room.setStyle', { id: 'a', ...style }).state;
    const merged = run(m, 'room.add', { id: 'b', layerId, shape: rect(3, 1, 3, 3) }).state;
    expect(on(merged)).toHaveLength(1);
    expect(find(merged, 'a')).toMatchObject(style);
  });

  it('the part with another floor colour keeps it as a floor over the room', () => {
    const m = run(freshMap(), 'room.add', { id: 'a', layerId, shape: rect(1, 1, 3, 3) }).state;
    const { after, undone } = executeAndUndo(m, 'room.add', {
      id: 'b',
      layerId,
      shape: rect(4, 1, 3, 3),
      floorColor: TINT,
    });
    expect(on(after).map((e) => e.kind)).toEqual(['room', 'pattern']);
    expect(on(after)[1]).toMatchObject({ color: TINT });
    expect(undone).toEqual(m);
  });

  it('painted floors merge only with the same colours and edge', () => {
    const add = (m: MapState, id: string, x: number, more: object = {}) =>
      run(m, 'pattern.add', { id, layerId, shape: rect(x, 1, 2, 2), ...more }).state;
    const edge = { width: 0.5 };
    const first = add(freshMap(), 'a', 1, { color: TINT, edge });
    expect(on(add(first, 'b', 3))).toHaveLength(2);
    expect(on(add(first, 'b', 3, { color: TINT }))).toHaveLength(2);
    expect(on(add(first, 'b', 3, { color: { ...TINT, adjust: { hue: 0 } }, edge }))).toHaveLength(
      1,
    );
  });
});

describe('soft floor edges', () => {
  it('are set, changed and removed; undo is exact', () => {
    const map = scene();
    const { after, undone } = executeAndUndo(map, 'pattern.setStyle', {
      id: 'floor',
      edge: { width: 1, smoothness: 0, invert: true },
    });
    expect(find(after, 'floor')).toMatchObject({ edge: { width: 1, invert: true } });
    expect(undone).toEqual(map);
    expect(checkElements(after, registry)).toEqual([]);
    const round = run(after, 'pattern.setStyle', {
      id: 'floor',
      edge: { width: 2, smoothness: 0.5, invert: false },
    }).state;
    expect(find(round, 'floor')?.['edge' as never]).toEqual({ width: 2, smoothness: 0.5 });
    expect(run(round, 'pattern.setStyle', { id: 'floor', edge: null }).state).toEqual(map);
    expect(runFailing(map, 'pattern.setStyle', { id: 'floor', edge: { width: 9 } }).code).toBe(
      'invalid_params',
    );
  });
});
