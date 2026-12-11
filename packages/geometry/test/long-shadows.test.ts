import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLIPPER_SCALE } from '../src/boolean';
import { longShadows, ringSegments } from '../src/long-shadows';
import { pointInArea, polygonArea } from '../src/measure';
import type { Area, Point } from '../src/types';

const areaOf = (area: Area) => area.reduce((sum, p) => sum + polygonArea(p), 0);
const p = (x: number, y: number): Point => ({ x, y });
/**
 * Clipper rounds points to 1 / CLIPPER_SCALE px: each point moves by at most half a step per axis,
 * so a polygon's area changes by at most its perimeter × that step (the precision, not a guess).
 */
const roundingSlack = (perimeter: number) => (perimeter * Math.SQRT2) / CLIPPER_SCALE;

describe('longShadows (ADR-0023)', () => {
  it('a wall throws a parallelogram of its length in the shadow direction', () => {
    // A wall from (0,0) to (100,0), shadows falling down (90°) 50 px long.
    const area = longShadows([{ segments: [{ a: p(0, 0), b: p(100, 0) }], length: 50 }], 90);
    expect(areaOf(area)).toBeCloseTo(100 * 50, 3);
    expect(pointInArea(area, p(50, 25))).toBe(true);
    expect(pointInArea(area, p(50, -5))).toBe(false); // the lit side
    expect(pointInArea(area, p(50, 55))).toBe(false); // beyond its length
    // At 45° the parallelogram leans: same area (base × height), shifted to the right.
    const leaning = longShadows(
      [{ segments: [{ a: p(0, 0), b: p(100, 0) }], length: 50 * Math.SQRT2 }],
      45,
    );
    expect(areaOf(leaning)).toBeCloseTo(100 * 50, 2);
    expect(pointInArea(leaning, p(140, 45))).toBe(true);
    expect(pointInArea(leaning, p(5, 45))).toBe(false);
  });

  it('a wall along the light throws no area; zero length throws nothing', () => {
    expect(longShadows([{ segments: [{ a: p(0, 0), b: p(100, 0) }], length: 50 }], 0)).toEqual([]);
    expect(longShadows([{ segments: [{ a: p(0, 0), b: p(0, 100) }], length: 0 }], 0)).toEqual([]);
    expect(longShadows([], 30)).toEqual([]);
  });

  it('an object is not in its own shadow, but in the shadow of another', () => {
    const square = (x: number, y: number, s: number) => [
      p(x, y),
      p(x + s, y),
      p(x + s, y + s),
      p(x, y + s),
    ];
    const a = square(0, 0, 20);
    const b = square(30, 0, 20); // to the right of a, shadows fall to the right
    const area = longShadows(
      [
        { segments: ringSegments([a]), own: [a], length: 40 },
        { segments: ringSegments([b]), own: [b], length: 40 },
      ],
      0,
    );
    expect(pointInArea(area, p(10, 10))).toBe(false); // a is lit
    expect(pointInArea(area, p(25, 10))).toBe(true); // between a and b: a's shadow
    expect(pointInArea(area, p(40, 10))).toBe(true); // b lies in a's shadow
    expect(pointInArea(area, p(85, 10))).toBe(true); // b's own shadow
    expect(pointInArea(area, p(95, 10))).toBe(false); // beyond b's shadow
  });

  it('property: every point swept from a wall within its length is in shadow, the area never exceeds the parallelograms', () => {
    const coord = fc.integer({ min: -500, max: 500 });
    const segment = fc.record({
      a: fc.record({ x: coord, y: coord }),
      b: fc.record({ x: coord, y: coord }),
    });
    fc.assert(
      fc.property(
        fc.array(segment, { minLength: 1, maxLength: 6 }),
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 1, max: 300 }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        (segments, direction, length, s, t) => {
          const area = longShadows([{ segments, length }], direction);
          const rad = (direction * Math.PI) / 180;
          let bound = 0;
          let perimeter = 0;
          for (const { a, b } of segments) {
            perimeter += 2 * (Math.hypot(b.x - a.x, b.y - a.y) + length);
            const cross = Math.abs((b.x - a.x) * Math.sin(rad) - (b.y - a.y) * Math.cos(rad));
            bound += cross * length;
            if (cross * length < 50) continue; // too thin to test a point inside reliably
            // A point inside this wall's parallelogram, away from its edges.
            const q = {
              x: a.x + (b.x - a.x) * s + Math.cos(rad) * length * t,
              y: a.y + (b.y - a.y) * s + Math.sin(rad) * length * t,
            };
            expect(pointInArea(area, q)).toBe(true);
          }
          expect(areaOf(area)).toBeLessThanOrEqual(bound + roundingSlack(perimeter));
        },
      ),
      { numRuns: 300 },
    );
  });

  it('property: the same casters in any order give the same area', () => {
    const coord = fc.integer({ min: -300, max: 300 });
    const segment = fc.record({
      a: fc.record({ x: coord, y: coord }),
      b: fc.record({ x: coord, y: coord }),
    });
    fc.assert(
      fc.property(fc.array(segment, { minLength: 2, maxLength: 6 }), (segments) => {
        const forward = longShadows(
          segments.map((s) => ({ segments: [s], length: 80 })),
          120,
        );
        const backward = longShadows(
          [...segments].reverse().map((s) => ({ segments: [{ a: s.b, b: s.a }], length: 80 })),
          120,
        );
        const perimeter = segments.reduce(
          (sum, { a, b }) => sum + 2 * (Math.hypot(b.x - a.x, b.y - a.y) + 80),
          0,
        );
        expect(Math.abs(areaOf(backward) - areaOf(forward))).toBeLessThanOrEqual(
          2 * roundingSlack(perimeter),
        );
      }),
      { numRuns: 200 },
    );
  });
});

describe('longShadows with sloped segments and covered areas (ADR-0024)', () => {
  it('a segment with different lengths at its ends throws a trapezoid; covered areas are in shadow', () => {
    // Shadows fall down (90°): 20 px at x = 0, 60 px at x = 100.
    const area = longShadows(
      [{ segments: [{ a: p(0, 0), b: p(100, 0), la: 20, lb: 60 }], length: 0 }],
      90,
    );
    expect(areaOf(area)).toBeCloseTo((100 * (20 + 60)) / 2, 1);
    expect(pointInArea(area, p(90, 50))).toBe(true);
    expect(pointInArea(area, p(10, 50))).toBe(false);
    const covered = longShadows(
      [
        {
          segments: [],
          length: 0,
          covered: [[p(0, 0), p(0, 10), p(10, 10), p(10, 0)]],
        },
      ],
      0,
    );
    expect(areaOf(covered)).toBeCloseTo(100, 3);
  });
});
