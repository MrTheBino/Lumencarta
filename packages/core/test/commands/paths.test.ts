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
