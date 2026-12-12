import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeArea } from '../src/boolean';
import { distanceToEdges, pointInArea } from '../src/measure';
import { ObstacleIndex, type TurnedBox } from '../src/obstacles';
import type { Point } from '../src/types';

const coordinate = fc.integer({ min: -400, max: 400 });
const point = fc.record({ x: coordinate, y: coordinate });
const box: fc.Arbitrary<TurnedBox> = fc.record({
  x: coordinate,
  y: coordinate,
  width: fc.integer({ min: 0, max: 300 }),
  height: fc.integer({ min: 0, max: 300 }),
  rotation: fc.integer({ min: 0, max: 359 }),
});

/** Points all over a box, edges included, at most `gap` apart. */
function samples(b: TurnedBox, gap: number): Point[] {
  const angle = (b.rotation * Math.PI) / 180;
  const nx = Math.ceil(b.width / gap) + 1;
  const ny = Math.ceil(b.height / gap) + 1;
  const out: Point[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * b.width;
      const y = (j / ny - 0.5) * b.height;
      out.push({
        x: b.x + x * Math.cos(angle) - y * Math.sin(angle),
        y: b.y + x * Math.sin(angle) + y * Math.cos(angle),
      });
    }
  return out;
}

describe('ObstacleIndex', () => {
  it('agrees with measuring many points of the box against a filled shape', () => {
    fc.assert(
      fc.property(
        fc.array(point, { minLength: 3, maxLength: 7 }),
        fc.integer({ min: 0, max: 80 }),
        fc.integer({ min: 30, max: 500 }),
        box,
        (ring, distance, bucket, b) => {
          const area = normalizeArea([{ outer: ring, holes: [] }]);
          fc.pre(area.length > 0);
          const lines = area
            .flatMap((p) => [p.outer, ...p.holes])
            .map((points) => ({ points, closed: true }));
          const index = new ObstacleIndex([{ lines, radius: 0, area }], distance, bucket);
          const gap = 8;
          const nearest = Math.min(
            ...samples(b, gap).map((p) => (pointInArea(area, p) ? 0 : distanceToEdges(area, p))),
          );
          if (index.touches(b)) expect(nearest).toBeLessThan(distance + gap);
          else expect(nearest).toBeGreaterThanOrEqual(distance - 1e-6);
        },
      ),
      { numRuns: 400 },
    );
  });

  it('a line takes its width, open or closed, and a single point its radius', () => {
    const at = (x: number, y: number) => ({ x, y, width: 0, height: 0, rotation: 0 });
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const open = new ObstacleIndex([{ lines: [{ points, closed: false }], radius: 10 }], 5, 64);
    expect(open.touches(at(50, 14))).toBe(true);
    expect(open.touches(at(50, 16))).toBe(false);
    expect(open.touches(at(40, 40))).toBe(false); // the closing side
    const closed = new ObstacleIndex([{ lines: [{ points, closed: true }], radius: 10 }], 5, 64);
    expect(closed.touches(at(40, 40))).toBe(true);
    const dot = new ObstacleIndex(
      [{ lines: [{ points: [{ x: 5, y: 5 }], closed: false }], radius: 20 }],
      0,
      64,
    );
    expect(dot.touches(at(5, 24))).toBe(true);
    expect(dot.touches(at(5, 26))).toBe(false);
  });

  it('a box inside a shape and a shape inside a box touch; inside a hole they do not', () => {
    const square = (a: number, b: number) => [
      { x: a, y: a },
      { x: b, y: a },
      { x: b, y: b },
      { x: a, y: b },
    ];
    const area = [{ outer: square(0, 1000), holes: [square(300, 700)] }];
    const lines = [square(0, 1000), square(300, 700)].map((points) => ({ points, closed: true }));
    const index = new ObstacleIndex([{ lines, radius: 0, area }], 0, 100);
    const around = (x: number, size: number) => ({
      x,
      y: 500,
      width: size,
      height: size,
      rotation: 30,
    });
    expect(index.touches(around(150, 20))).toBe(true);
    expect(index.touches(around(500, 20))).toBe(false);
    expect(index.touches(around(500, 5000))).toBe(true);
    expect(index.touches(around(5000, 20))).toBe(false);
  });
});
