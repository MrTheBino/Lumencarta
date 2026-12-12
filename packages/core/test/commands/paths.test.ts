import { describe, expect, it } from 'vitest';
import { isPathElement } from '../../src/elements/path';
import { checkElements } from '../../src/elements/validate';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const pts = [
  { x: 1, y: 1 },
  { x: 4, y: 2 },
  { x: 6, y: 5 },
];

describe('path.draw', () => {
  it('execute: adds an open path in map pixels on top of the layer', () => {
    const m = run(freshMap(), 'path.draw', { id: 'p', layerId: 'id-3', points: pts }).state;
    const path = m.floors[0]?.layers[0]?.elements.find(isPathElement);
    expect(path).toEqual({
      id: 'p',
      kind: 'path',
      points: pts.map((q) => ({ x: q.x * 256, y: q.y * 256 })),
      closed: false,
      texture: { builtin: 'path-trail' },
      width: null,
    });
    expect(checkElements(m, registry)).toEqual([]);
  });

  it('undo: restores the previous map exactly', () => {
    const r = executeAndUndo(freshMap(), 'path.draw', {
      id: 'p',
      layerId: 'id-3',
      points: pts,
      closed: true,
      width: 0.5,
      texture: { pack: 'mini0001', path: 'textures/paths/rope.png' },
    });
    expect(r.after.floors[0]?.layers[0]?.elements[0]).toMatchObject({ closed: true, width: 128 });
    expect(r.undone).toEqual(freshMap());
  });

  it('takes pixels, an insert index, and rejects bad input with clear messages', () => {
    const m = run(freshMap(), 'path.draw', { id: 'a', layerId: 'id-3', points: pts }).state;
    const below = run(m, 'path.draw', {
      id: 'b',
      layerId: 'id-3',
      unit: 'px',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      index: 0,
    }).state;
    expect(below.floors[0]?.layers[0]?.elements.map((e) => e.id)).toEqual(['b', 'a']);
    expect(runFailing(freshMap(), 'path.draw', { id: 'p', layerId: 'x', points: pts }).code).toBe(
      'not_found',
    );
    expect(runFailing(m, 'path.draw', { id: 'a', layerId: 'id-3', points: pts }).code).toBe(
      'conflict',
    );
    expect(
      runFailing(freshMap(), 'path.draw', { id: 'p', layerId: 'id-3', points: [pts[0], pts[0]] })
        .message,
    ).toMatch(/two different points/);
    expect(
      runFailing(freshMap(), 'path.draw', {
        id: 'p',
        layerId: 'id-3',
        points: pts.slice(0, 2),
        closed: true,
      }).message,
    ).toMatch(/three points/);
  });
});

describe('path.update', () => {
  const base = run(freshMap(), 'path.draw', { id: 'p', layerId: 'id-3', points: pts }).state;

  it('execute: changes only what is given; undo restores exactly', () => {
    const moved = executeAndUndo(base, 'path.update', {
      id: 'p',
      points: [
        { x: 1, y: 1 },
        { x: 5, y: 3 },
        { x: 6, y: 5 },
        { x: 8, y: 6 },
      ],
    });
    expect(moved.after.floors[0]?.layers[0]?.elements[0]).toMatchObject({
      points: [
        { x: 256, y: 256 },
        { x: 1280, y: 768 },
        { x: 1536, y: 1280 },
        { x: 2048, y: 1536 },
      ],
      closed: false,
      texture: { builtin: 'path-trail' },
      width: null,
    });
    expect(moved.undone).toEqual(base);
    const styled = run(base, 'path.update', {
      id: 'p',
      closed: true,
      texture: { builtin: 'path-cobble' },
      width: 0.25,
    }).state;
    expect(styled.floors[0]?.layers[0]?.elements[0]).toMatchObject({
      closed: true,
      width: 64,
      points: base.floors[0]?.layers[0]?.elements[0]?.['points'],
    });
    expect(
      run(styled, 'path.update', { id: 'p', width: null }).state.floors[0]?.layers[0]?.elements[0],
    ).toMatchObject({ width: null });
  });

  it('rejects unknown IDs, other kinds, too few points and no-op changes', () => {
    expect(runFailing(base, 'path.update', { id: 'x', closed: true }).code).toBe('not_found');
    expect(runFailing(base, 'path.update', { id: 'id-3', closed: true }).code).toBe('not_found');
    const withWall = run(base, 'wall.draw', { id: 'w', layerId: 'id-3', points: pts }).state;
    expect(runFailing(withWall, 'path.update', { id: 'w', closed: true }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(base, 'path.update', { id: 'p', points: [pts[0], pts[0]] }).code).toBe(
      'invalid_params',
    );
    const two = run(freshMap(), 'path.draw', {
      id: 'q',
      layerId: 'id-3',
      points: pts.slice(0, 2),
    }).state;
    expect(runFailing(two, 'path.update', { id: 'q', closed: true }).message).toMatch(
      /three points/,
    );
    expect(runFailing(base, 'path.update', { id: 'p', closed: false }).code).toBe('no_change');
  });
});

describe('soft path ends and sides (UI-11)', () => {
  it('draw_path stores fades in map pixels and soft sides; 0 stores nothing; undo is exact', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'path.draw', {
      id: 'p',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 6, y: 1 },
      ],
      fadeStart: 1,
      fadeEnd: 0.5,
      softEdge: 0.4,
    });
    expect(r.after.floors[0]?.layers[0]?.elements[0]).toMatchObject({
      fadeStart: 256,
      fadeEnd: 128,
      softEdge: 0.4,
    });
    expect(r.undone).toEqual(before);
    const hard = run(before, 'path.draw', {
      id: 'q',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 6, y: 1 },
      ],
    }).state.floors[0]?.layers[0]?.elements[0];
    expect(hard && ['fadeStart', 'fadeEnd', 'softEdge'].some((k) => k in hard)).toBe(false);
  });

  it('update_path changes or removes them; the rest stays', () => {
    const m = run(freshMap(), 'path.draw', {
      id: 'p',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 6, y: 1 },
      ],
      fadeEnd: 1,
    }).state;
    const r = executeAndUndo(m, 'path.update', { id: 'p', fadeStart: 2, fadeEnd: 0, softEdge: 1 });
    const path = r.after.floors[0]?.layers[0]?.elements[0];
    expect(path).toMatchObject({ fadeStart: 512, softEdge: 1 });
    expect(path && 'fadeEnd' in path).toBe(false);
    expect(r.undone).toEqual(m);
    expect(runFailing(m, 'path.update', { id: 'p', softEdge: 1.5 }).code).toBe('invalid_params');
    expect(runFailing(m, 'path.update', { id: 'p', fadeEnd: 1 }).code).toBe('no_change');
  });
});

describe('path looks of phase 17', () => {
  const look = {
    flip: true,
    offset: 0.25,
    taperStart: 1,
    taperEnd: 2,
    smoothness: 0.5,
    color: { tint: 'ff8800', adjust: { hue: 0, contrast: 0.2 } },
  };
  const stored = {
    flip: true,
    offset: 0.25,
    taperStart: 256,
    taperEnd: 512,
    smoothness: 0.5,
    color: { tint: 'ff8800', adjust: { contrast: 0.2 } },
  };
  const draw = (more: Record<string, unknown>) => ({
    id: 'p',
    layerId: 'id-3',
    points: pts,
    ...more,
  });
  const path = (m: ReturnType<typeof freshMap>) => m.floors[0]?.layers[0]?.elements[0];

  it('draws with them; plain values are not stored', () => {
    const { after, undone } = executeAndUndo(freshMap(), 'path.draw', draw(look));
    expect(path(after)).toMatchObject(stored);
    expect(checkElements(after, registry)).toEqual([]);
    expect(undone).toEqual(freshMap());
    const plain = run(freshMap(), 'path.draw', draw({})).state;
    const spelled = run(
      freshMap(),
      'path.draw',
      draw({
        flip: false,
        offset: 1,
        taperStart: 0,
        smoothness: 1,
        color: { tintMode: 'recolor', adjust: { hue: 0 } },
      }),
    ).state;
    expect(spelled).toEqual(plain);
  });

  it('changes and removes each on its own, exactly undoable', () => {
    const full = run(freshMap(), 'path.draw', draw({ ...look, fadeEnd: 1, width: 0.5 })).state;
    for (const [key, off] of [
      ['flip', false],
      ['offset', 0],
      ['taperStart', 0],
      ['taperEnd', 0],
      ['smoothness', 1],
      ['color', null],
    ] as const) {
      const { after, undone } = executeAndUndo(full, 'path.update', { id: 'p', [key]: off });
      const rest = Object.fromEntries(Object.entries(path(full) ?? {}).filter(([k]) => k !== key));
      expect(path(after), key).toEqual(rest);
      expect(undone).toEqual(full);
    }
  });

  it('reverse turns points, fades and points round; twice gives the same path', () => {
    const one = run(freshMap(), 'path.draw', draw({ ...look, fadeStart: 0.5 })).state;
    const { after, undone } = executeAndUndo(one, 'path.update', { id: 'p', reverse: true });
    expect(path(after)).toMatchObject({
      points: [...pts].reverse().map((q) => ({ x: q.x * 256, y: q.y * 256 })),
      taperStart: 512,
      taperEnd: 256,
      fadeEnd: 128,
      flip: true,
      offset: 0.25,
    });
    expect(path(after)).not.toHaveProperty('fadeStart');
    expect(undone).toEqual(one);
    expect(run(after, 'path.update', { id: 'p', reverse: true }).state).toEqual(one);
  });
});
