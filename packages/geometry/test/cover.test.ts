import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { closeGaps, obstacleArea, subtractArea, unionAll } from '../src/boolean';
import { areaOf, ringSelfIntersects, ringsOf } from '../src/measure';
import { rectangle } from '../src/shapes';
import type { Area } from '../src/types';

const box = (x: number, y: number, w: number, h: number): Area => [rectangle(x, y, w, h)];

describe('obstacleArea: the area lines and shapes cover', () => {
  const corner = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it('an open line is a band with straight ends, a closed one a frame', () => {
    const open = obstacleArea({ lines: [{ points: corner, closed: false }], radius: 10 });
    expect(areaOf(open)).toBeCloseTo(110 * 20 + 90 * 20, 3);
    const longer = obstacleArea(
      { lines: [{ points: corner, closed: false }], radius: 10 },
      'square',
    );
    expect(areaOf(longer)).toBeCloseTo(areaOf(open) + 2 * 10 * 20, 3);
    const square = [...corner, { x: 0, y: 100 }];
    const frame = obstacleArea({ lines: [{ points: square, closed: true }], radius: 10 });
    expect(frame.map((p) => p.holes.length)).toEqual([1]);
    expect(areaOf(frame)).toBeCloseTo(120 * 120 - 80 * 80, 3);
  });

  it('with its inside: grown by the radius; without radius exactly the inside', () => {
    const area = box(0, 0, 100, 50);
    const lines = ringsOf(area).map((points) => ({ points, closed: true }));
    expect(areaOf(obstacleArea({ lines, area, radius: 5 }))).toBeCloseTo(110 * 60, 3);
    expect(areaOf(obstacleArea({ lines, area, radius: 0 }))).toBeCloseTo(100 * 50, 3);
  });

  it('a line without width and a single point cover nothing', () => {
    expect(obstacleArea({ lines: [{ points: corner, closed: false }], radius: 0 })).toEqual([]);
    const dot = [{ points: [{ x: 5, y: 5 }], closed: false }];
    expect(obstacleArea({ lines: dot, radius: 10 })).toEqual([]);
  });
});

describe('closeGaps', () => {
  it('joins parts up to the gap apart, keeps wider gaps and the outline', () => {
    const two = (gap: number) => [...box(0, 0, 100, 40), ...box(0, 40 + gap, 100, 40)];
    expect(areaOf(closeGaps(two(9), 10))).toBeCloseTo(100 * 89, 3);
    expect(areaOf(closeGaps(two(11), 10))).toBeCloseTo(100 * 80, 3);
  });

  it('fills narrow holes only', () => {
    const ring = (hole: number) => subtractArea(box(0, 0, 100, 100), box(40, 40, hole, hole));
    expect(areaOf(closeGaps(ring(9), 10))).toBeCloseTo(100 * 100, 3);
    expect(areaOf(closeGaps(ring(20), 10))).toBeCloseTo(100 * 100 - 400, 3);
  });

  it('property: covers all that was there, stays near it, and its rings are simple', () => {
    const part = fc.record({
      x: fc.integer({ min: 0, max: 400 }),
      y: fc.integer({ min: 0, max: 400 }),
      w: fc.integer({ min: 5, max: 200 }),
      h: fc.integer({ min: 5, max: 200 }),
    });
    fc.assert(
      fc.property(
        fc.array(part, { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 2, max: 60 }),
        (parts, gap) => {
          const area = unionAll(parts.map((p) => box(p.x, p.y, p.w, p.h)));
          const closed = closeGaps(area, gap);
          expect(areaOf(subtractArea(area, closed))).toBeLessThan(0.5);
          const near = unionAll(
            parts.map((p) => box(p.x - gap, p.y - gap, p.w + 2 * gap, p.h + 2 * gap)),
          );
          expect(areaOf(subtractArea(closed, near))).toBeLessThan(0.5);
          for (const ring of ringsOf(closed)) expect(ringSelfIntersects(ring)).toBe(false);
        },
      ),
      { numRuns: 300 },
    );
  });
});
