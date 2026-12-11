import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { wallCorners } from '../src/wall-corners';
import type { Point } from '../src/types';

const p = (x: number, y: number): Point => ({ x, y });

describe('wallCorners (UI-12)', () => {
  it('a closed rectangle has four corners, each turned with its outgoing wall', () => {
    const corners = wallCorners([p(0, 0), p(10, 0), p(10, 5), p(0, 5)], true);
    expect(corners.map((c) => [c.x, c.y])).toEqual([
      [0, 0],
      [10, 0],
      [10, 5],
      [0, 5],
    ]);
    expect(corners.map((c) => Math.round((c.angle * 180) / Math.PI))).toEqual([0, 90, 180, -90]);
  });

  it('an open wall: both ends and the turns, but not a straight point or a slight bend', () => {
    const corners = wallCorners(
      [p(0, 0), p(5, 0), p(10, 0), p(15, 1), p(15, 10), p(15, 10)],
      false,
    );
    expect(corners.map((c) => [c.x, c.y])).toEqual([
      [0, 0],
      [15, 1],
      [15, 10],
    ]);
  });

  it('a closing point that repeats the first is ignored; too few points give nothing', () => {
    expect(wallCorners([p(0, 0), p(4, 0), p(4, 4), p(0, 0)], true)).toHaveLength(3);
    expect(wallCorners([p(1, 1)], false)).toEqual([]);
    expect(wallCorners([p(1, 1), p(1, 1)], true)).toEqual([]);
  });

  it('property: every corner is one of the points; open walls always have both ends', () => {
    const coord = fc.integer({ min: -50, max: 50 });
    fc.assert(
      fc.property(
        fc.array(fc.record({ x: coord, y: coord }), { minLength: 2, maxLength: 10 }),
        fc.boolean(),
        (pts, closed) => {
          const corners = wallCorners(pts, closed);
          for (const c of corners) expect(pts.some((q) => q.x === c.x && q.y === c.y)).toBe(true);
          const distinct = pts.filter(
            (q, i) => i === 0 || q.x !== pts[i - 1]?.x || q.y !== pts[i - 1]?.y,
          );
          if (!closed && distinct.length >= 2) {
            expect(corners[0]).toMatchObject(distinct[0] ?? {});
            expect(corners.at(-1)).toMatchObject(distinct.at(-1) ?? {});
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
