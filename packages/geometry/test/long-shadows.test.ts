import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLIPPER_SCALE, subtractArea, unionAll, unionAreas } from '../src/boolean';
import { casterShadow, longShadows, ringSegments, type ShadowCaster } from '../src/long-shadows';
import { pointInArea, polygonArea } from '../src/measure';
import type { Area, Point, Ring } from '../src/types';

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
            // A point closer to an edge than Clipper's precision may fall on either side (Q-133):
            // its distance to the parallelogram's edges is sin(angle) × the shortest way along.
            const wall = Math.hypot(b.x - a.x, b.y - a.y);
            const sin = cross / wall;
            const toEdge = sin * Math.min(t * length, (1 - t) * length, s * wall, (1 - s) * wall);
            if (toEdge < 2 / CLIPPER_SCALE) continue;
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

describe('longShadows of many casters (UI-16)', () => {
  const square = (x: number, y: number, size: number): Ring => [
    p(x, y),
    p(x + size, y),
    p(x + size, y + size),
    p(x, y + size),
  ];

  it('property: one union of all caster shadows is the area of joining them one by one', () => {
    const caster = fc
      .record({
        x: fc.integer({ min: -300, max: 300 }),
        y: fc.integer({ min: -300, max: 300 }),
        size: fc.integer({ min: 5, max: 120 }),
        length: fc.integer({ min: 0, max: 250 }),
      })
      .map(({ x, y, size, length }): ShadowCaster => {
        const own = [square(x, y, size)];
        return { segments: ringSegments(own), own, length };
      });
    fc.assert(
      fc.property(
        fc.array(caster, { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 0, max: 359 }),
        (casters, direction) => {
          const once = longShadows(casters, direction);
          // How the area was made before: each caster's shadow joined to the result in turn.
          const stepwise = casters.reduce<Area>(
            (sum, c) => unionAreas(sum, casterShadow(c, direction)),
            [],
          );
          const perimeter = casters.reduce(
            (sum, c) =>
              sum + 4 * (Math.sqrt(areaOf([{ outer: c.own?.[0] ?? [], holes: [] }])) + c.length),
            0,
          );
          const difference =
            areaOf(subtractArea(once, stepwise)) + areaOf(subtractArea(stepwise, once));
          expect(difference).toBeLessThanOrEqual(2 * roundingSlack(perimeter));
        },
      ),
      { numRuns: 200 },
    );
  });

  // Measures time: not while Stryker's slower code runs (Q-168).
  it.skipIf(process.env['MUTATION_RUN'])(
    'many casters: one union is many times faster than joining shadows one by one (measured)',
    () => {
      // A forest map like the one that froze the app (2026-12-11), smaller: 10 tree tops and 30
      // plants with wavy outlines of 200 and 50 points. On 40 tree tops and 150 plants it measured
      // 13.7 s one by one and 0.7 s at once. Both run here at the same time, so a busy machine
      // slows both alike.
      const blob = (cx: number, cy: number, r: number, n: number, seed: number): Ring =>
        Array.from({ length: n }, (_, i) => {
          const t = (i / n) * 2 * Math.PI;
          const rr = r * (0.8 + 0.2 * Math.sin(t * 7 + seed) + 0.05 * Math.sin(t * 31 + seed));
          return p(cx + rr * Math.cos(t), cy + rr * Math.sin(t));
        });
      const cell = 256;
      const casters: ShadowCaster[] = [];
      for (let i = 0; i < 10; i++) {
        const own = [blob((i * 977) % 7680, (i * 613) % 5120, 2.5 * cell, 200, i)];
        casters.push({ segments: ringSegments(own), own, length: 2.8 * cell });
      }
      for (let i = 0; i < 30; i++) {
        const own = [blob((i * 331) % 7680, (i * 727) % 5120, 0.6 * cell, 50, 10 + i)];
        casters.push({ segments: ringSegments(own), own, length: 0.35 * cell });
      }
      const shadows = casters.map((c) => casterShadow(c, 50));
      let start = performance.now();
      const stepwise = shadows.reduce<Area>((sum, shadow) => unionAreas(sum, shadow), []);
      const stepwiseMs = performance.now() - start;
      start = performance.now();
      const once = unionAll(shadows);
      const onceMs = performance.now() - start;
      expect(areaOf(once)).toBeCloseTo(areaOf(stepwise), -2);
      // Measured: about 30 times faster on this scene (0.7 s against 25 ms); more on larger ones.
      expect(onceMs * 4).toBeLessThan(stepwiseMs);
    },
    60_000,
  );
});
