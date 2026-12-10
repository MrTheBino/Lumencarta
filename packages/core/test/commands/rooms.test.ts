import { areaOf, ringSelfIntersects, ringsOf } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import type { RoomElement } from '../../src/elements/structure';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const layer = (m: MapState) => m.floors[0]?.layers[0]?.elements ?? [];
const rooms = (m: MapState) => layer(m).filter((e): e is RoomElement => e.kind === 'room');
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const add = (m: MapState, id: string, shape: unknown) =>
  run(m, 'room.add', { id, layerId: 'id-3', shape }).state;

describe('room.add', () => {
  it('execute: adds a room in cells with default styles', () => {
    const { after } = executeAndUndo(freshMap(), 'room.add', {
      id: 'r1',
      layerId: 'id-3',
      shape: rect(1, 1, 4, 3),
    });
    expect(rooms(after)).toEqual([
      {
        id: 'r1',
        kind: 'room',
        polygons: [{ outer: expect.any(Array) as unknown, holes: [] }],
        wall: { builtin: 'wall-stone' },
        floor: { builtin: 'floor-flagstone' },
        join: 'bevel',
      },
    ]);
    expect(areaOf(rooms(after)[0]?.polygons ?? [])).toBe(4 * 3 * 256 * 256);
  });

  it('undo: restores the previous map exactly', () => {
    const before = add(freshMap(), 'r0', rect(10, 10, 2, 2));
    expect(
      executeAndUndo(before, 'room.add', { id: 'r1', layerId: 'id-3', shape: rect(1, 1, 4, 3) })
        .undone,
    ).toEqual(before);
  });

  it('accepts pixels, ellipses, polygons and curves', () => {
    let m = freshMap();
    m = run(m, 'room.add', {
      id: 'px',
      layerId: 'id-3',
      unit: 'px',
      shape: rect(0, 0, 256, 256),
    }).state;
    m = add(m, 'circle', { type: 'ellipse', cx: 10, cy: 10, rx: 1, ry: 1 });
    m = add(m, 'poly', {
      type: 'polygon',
      points: [
        { x: 20, y: 0 },
        { x: 24, y: 0 },
        { x: 20, y: 3 },
      ],
    });
    m = add(m, 'curve', {
      type: 'curve',
      anchors: [
        { point: { x: 5, y: 15 }, in: { x: 4, y: 15 }, out: { x: 6, y: 15 } },
        { point: { x: 7, y: 18 }, in: { x: 7, y: 17 }, out: { x: 7, y: 19 } },
      ],
    });
    expect(rooms(m).map((r) => r.id)).toEqual(['px', 'circle', 'poly', 'curve']);
    expect(rooms(m)[1]?.polygons[0]?.outer).toHaveLength(28); // one-cell circle, as in DungeonDraft
  });

  it('roadmap phase 3: a round room, an angled corridor and an L-shaped room merge into one room without gaps', () => {
    let m = freshMap();
    m = add(m, 'l-a', rect(2, 2, 6, 2)); // L-room, horizontal arm
    m = add(m, 'l-b', rect(2, 2, 2, 6)); // L-room, vertical arm (overlaps)
    expect(rooms(m)).toHaveLength(1);
    m = add(m, 'corridor', {
      type: 'polygon',
      points: [
        { x: 7, y: 3 },
        { x: 8, y: 2.5 },
        { x: 12, y: 7 },
        { x: 11, y: 7.5 },
      ],
    });
    m = add(m, 'round', { type: 'ellipse', cx: 12, cy: 8.5, rx: 2, ry: 2 }); // overlaps the corridor end at (12, 7)
    const all = rooms(m);
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe('l-a'); // keeps the ID of the first room it touched
    expect(all[0]?.polygons).toHaveLength(1);
    expect(all[0]?.polygons[0]?.holes).toEqual([]);
    for (const ring of ringsOf(all[0]?.polygons ?? []))
      expect(ringSelfIntersects(ring)).toBe(false);
  });

  it('merges with all touching rooms and takes the place of the first one in the layer', () => {
    let m = run(freshMap(), 'asset.place', {
      id: 'a',
      layerId: 'id-3',
      pack: 'p',
      path: 'textures/objects/x.png',
      x: 0,
      y: 0,
    }).state;
    m = add(m, 'left', rect(0, 0, 2, 2));
    m = run(m, 'asset.place', {
      id: 'b',
      layerId: 'id-3',
      pack: 'p',
      path: 'textures/objects/x.png',
      x: 0,
      y: 0,
    }).state;
    m = add(m, 'right', rect(4, 0, 2, 2));
    const before = m;
    const { after, undone } = executeAndUndo(before, 'room.add', {
      id: 'bridge',
      layerId: 'id-3',
      shape: rect(1, 0, 4, 1),
    });
    expect(layer(after).map((e) => e.id)).toEqual(['a', 'left', 'b']);
    expect(undone).toEqual(before);
  });

  it('rejects unknown layers, used IDs and shapes without area', () => {
    expect(
      runFailing(freshMap(), 'room.add', { id: 'r', layerId: 'nope', shape: rect(0, 0, 1, 1) })
        .code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'room.add', { id: 'id-2', layerId: 'id-3', shape: rect(0, 0, 1, 1) })
        .code,
    ).toBe('conflict');
    const line = {
      type: 'polygon',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ],
    };
    expect(
      runFailing(freshMap(), 'room.add', { id: 'r', layerId: 'id-3', shape: line }).message,
    ).toMatch(/no area/);
    expect(
      runFailing(freshMap(), 'room.add', { id: 'r', layerId: 'id-3', shape: rect(0, 0, 0, 1) })
        .code,
    ).toBe('invalid_params');
  });
});

describe('room.subtract', () => {
  const big = () => add(freshMap(), 'r1', rect(0, 0, 6, 6));

  it('execute: cuts a hole with its own wall', () => {
    const { after } = executeAndUndo(big(), 'room.subtract', {
      layerId: 'id-3',
      shape: rect(2, 2, 2, 2),
    });
    expect(rooms(after)[0]?.polygons[0]?.holes).toHaveLength(1);
    expect(areaOf(rooms(after)[0]?.polygons ?? [])).toBe((36 - 4) * 256 * 256);
  });

  it('undo: restores the previous map exactly', () => {
    const before = big();
    expect(
      executeAndUndo(before, 'room.subtract', { layerId: 'id-3', shape: rect(4, 0, 3, 3) }).undone,
    ).toEqual(before);
  });

  it('removes rooms that are cut away completely and keeps the order of the others', () => {
    let m = add(freshMap(), 'small', rect(0, 0, 1, 1));
    m = add(m, 'other', rect(5, 5, 2, 2));
    const { after, undone } = executeAndUndo(m, 'room.subtract', {
      layerId: 'id-3',
      shape: rect(-1, -1, 3, 3),
    });
    expect(rooms(after).map((r) => r.id)).toEqual(['other']);
    expect(undone).toEqual(m);
  });

  it('splits a room into two polygons when cut through the middle', () => {
    const { after } = executeAndUndo(big(), 'room.subtract', {
      layerId: 'id-3',
      shape: rect(2, -1, 1, 8),
    });
    expect(rooms(after)[0]?.polygons).toHaveLength(2);
  });

  it('fails clearly when nothing overlaps (touching edges do not count)', () => {
    expect(
      runFailing(big(), 'room.subtract', { layerId: 'id-3', shape: rect(6, 0, 2, 2) }).message,
    ).toMatch(/does not overlap any room/);
    expect(
      runFailing(big(), 'room.subtract', { layerId: 'nope', shape: rect(0, 0, 1, 1) }).code,
    ).toBe('not_found');
  });
});

describe('wall.draw', () => {
  it('execute: draws an open wall in cells', () => {
    const { after } = executeAndUndo(freshMap(), 'wall.draw', {
      id: 'w1',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
      ],
    });
    expect(layer(after)).toEqual([
      {
        id: 'w1',
        kind: 'wall',
        points: [
          { x: 256, y: 256 },
          { x: 768, y: 256 },
        ],
        closed: false,
        wall: { builtin: 'wall-stone' },
        join: 'bevel',
      },
    ]);
  });

  it('undo: restores the previous map exactly', () => {
    const before = add(freshMap(), 'r', rect(0, 0, 2, 2));
    expect(
      executeAndUndo(before, 'wall.draw', {
        id: 'w1',
        layerId: 'id-3',
        unit: 'px',
        closed: true,
        index: 0,
        points: [
          { x: 0, y: 0 },
          { x: 9, y: 0 },
          { x: 9, y: 9 },
        ],
      }).undone,
    ).toEqual(before);
  });

  it('rejects walls without two different points, unknown layers and used IDs', () => {
    expect(
      runFailing(freshMap(), 'wall.draw', {
        id: 'w',
        layerId: 'id-3',
        points: [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
      }).message,
    ).toMatch(/two different points/);
    expect(
      runFailing(freshMap(), 'wall.draw', {
        id: 'w',
        layerId: 'nope',
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'wall.draw', {
        id: 'id-1',
        layerId: 'id-3',
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }).code,
    ).toBe('conflict');
  });
});

describe('layer.patchElements', () => {
  const note = (id: string) => ({ id, kind: 'note' });

  it('execute and undo: removes and inserts at exact positions', () => {
    let m = freshMap();
    for (const id of ['a', 'b', 'c'])
      m = run(m, 'element.restore', { layerId: 'id-3', element: note(id), index: 99 }).state;
    const { after, undone } = executeAndUndo(m, 'layer.patchElements', {
      layerId: 'id-3',
      remove: ['a', 'c'],
      insert: [
        { index: 0, element: note('x') },
        { index: 2, element: note('y') },
      ],
    });
    expect(layer(after).map((e) => e.id)).toEqual(['x', 'b', 'y']);
    expect(undone).toEqual(m);
  });

  it('rejects unknown elements, unknown layers and duplicate or used IDs', () => {
    expect(
      runFailing(freshMap(), 'layer.patchElements', {
        layerId: 'id-3',
        remove: ['nope'],
        insert: [],
      }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'layer.patchElements', { layerId: 'nope', remove: [], insert: [] })
        .code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'layer.patchElements', {
        layerId: 'id-3',
        remove: [],
        insert: [{ index: 0, element: note('id-2') }],
      }).code,
    ).toBe('conflict');
    expect(
      runFailing(freshMap(), 'layer.patchElements', {
        layerId: 'id-3',
        remove: [],
        insert: [
          { index: 0, element: note('d') },
          { index: 1, element: note('d') },
        ],
      }).code,
    ).toBe('conflict');
  });
});

describe('styles', () => {
  it('accepts known built-in and pack textures and rejects unknown built-ins', async () => {
    const { packWallEndPath, BUILTIN_TEXTURES, findBuiltin, builtinFile } =
      await import('../../src/elements/builtin-styles');
    const ok = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: rect(0, 0, 1, 1),
      wall: { pack: 'p', path: 'textures/walls/w.png' },
      floor: null,
    }).state;
    expect(rooms(ok)[0]).toMatchObject({ wall: { pack: 'p' }, floor: null });
    expect(
      runFailing(freshMap(), 'room.add', {
        id: 'r',
        layerId: 'id-3',
        shape: rect(0, 0, 1, 1),
        wall: { builtin: 'marble' },
      }).message,
    ).toMatch(/Unknown built-in texture. Known: wall-stone/);
    expect(packWallEndPath('textures/walls/Castle_Stone_Wall.png')).toBe(
      'textures/walls/Castle_Stone_Wall_end.png',
    );
    expect(
      BUILTIN_TEXTURES.filter((t) => t.kind === 'wall').every(
        (t) => t.end && builtinFile(t.end) === `${t.end}.png`,
      ),
    ).toBe(true);
    expect(findBuiltin('nope')).toBeUndefined();
  });
});

describe('wall.extend', () => {
  const base = () =>
    run(freshMap(), 'wall.draw', {
      layerId: 'id-3',
      id: 'w',
      points: [
        { x: 2, y: 2 },
        { x: 6, y: 2 },
      ],
    }).state;
  const pointsOf = (state: MapState) =>
    (state.floors[0]?.layers[0]?.elements.find((e) => e.id === 'w')?.['points'] ?? []) as {
      x: number;
      y: number;
    }[];

  it('execute: continues the wall at its end or start as one wall', () => {
    const atEnd = executeAndUndo(base(), 'wall.extend', {
      id: 'w',
      at: 'end',
      points: [
        { x: 6, y: 2 },
        { x: 6, y: 5 },
      ],
    });
    expect(pointsOf(atEnd.after)).toEqual([
      { x: 512, y: 512 },
      { x: 1536, y: 512 },
      { x: 1536, y: 1280 },
    ]);
    const atStart = executeAndUndo(base(), 'wall.extend', {
      id: 'w',
      at: 'start',
      points: [
        { x: 2, y: 5 },
        { x: 1, y: 5 },
      ],
    });
    expect(pointsOf(atStart.after)).toEqual([
      { x: 256, y: 1280 },
      { x: 512, y: 1280 },
      { x: 512, y: 512 },
      { x: 1536, y: 512 },
    ]);
  });

  it('undo: restores the exact map; doors keep their place when the start moves', () => {
    let state = base();
    state = run(state, 'door.place', { layerId: 'id-3', id: 'd', near: { x: 4, y: 2 } }).state;
    const door = state.floors[0]?.layers[0]?.elements.find((e) => e.id === 'd');
    const r = executeAndUndo(state, 'wall.extend', {
      id: 'w',
      at: 'start',
      points: [{ x: 2, y: 5 }],
    });
    expect(r.undone).toEqual(state);
    const moved = r.after.floors[0]?.layers[0]?.elements.find((e) => e.id === 'd');
    // The wall grew by 3 cells before the door: its distance from the start grows by as much.
    expect(moved?.['at']).toBe(Number(door?.['at']) + 3 * 256);
    expect(
      executeAndUndo(state, 'wall.extend', { id: 'w', at: 'end', points: [{ x: 9, y: 2 }] }).undone,
    ).toEqual(state);
  });

  it('explains what cannot be extended', () => {
    expect(
      runFailing(base(), 'wall.extend', { id: 'nope', at: 'end', points: [{ x: 1, y: 1 }] }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'wall.extend', { id: 'id-3', at: 'end', points: [{ x: 1, y: 1 }] })
        .code,
    ).toBe('not_found');
    expect(
      runFailing(base(), 'wall.extend', { id: 'w', at: 'end', points: [{ x: 6, y: 2 }] }).code,
    ).toBe('no_change');
    const closed = run(freshMap(), 'wall.draw', {
      layerId: 'id-3',
      id: 'c',
      closed: true,
      points: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 3 },
      ],
    }).state;
    expect(
      runFailing(closed, 'wall.extend', { id: 'c', at: 'end', points: [{ x: 5, y: 5 }] }).code,
    ).toBe('invalid_params');
  });
});
