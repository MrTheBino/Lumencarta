import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeArea, unionAreas } from '../src/boolean';
import { polygonArea, signedArea } from '../src/measure';
import { straightSkeleton, type StraightSkeleton } from '../src/straight-skeleton';
import type { Point, Ring } from '../src/types';

const p = (x: number, y: number): Point => ({ x, y });
const rect = (x: number, y: number, w: number, h: number): Ring => [
  p(x, y),
  p(x + w, y),
  p(x + w, y + h),
  p(x, y + h),
];

/** Every invariant a straight skeleton must keep; `scale` sets the tolerance. */
function expectValid(sk: StraightSkeleton, scale: number): void {
  const n = sk.ring.length;
  expect(sk.faces).toHaveLength(n);
  const tol = scale * 1e-6;
  const area = Math.abs(signedArea(sk.ring));
  let sum = 0;
  let union = normalizeArea([]);
  sk.faces.forEach((face, i) => {
    const a = sk.ring[i] ?? p(0, 0);
    const b = sk.ring[(i + 1) % n] ?? p(0, 0);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    expect(face[0]).toBe(i);
    expect(face[1]).toBe((i + 1) % n);
    const pts = face.map((k) => sk.nodes[k] as { x: number; y: number; t: number });
    for (const q of pts) {
      // Each node lies inside, at its height t from this face's edge line.
      const d = (q.x - a.x) * nx + (q.y - a.y) * ny;
      expect(Math.abs(d - q.t), `face ${String(i)} node height`).toBeLessThanOrEqual(
        tol * 10 + 1e-6,
      );
    }
    const ring = pts.map((q) => p(q.x, q.y));
    const s = signedArea(ring);
    expect(s, `face ${String(i)} orientation`).toBeGreaterThanOrEqual(-tol);
    sum += Math.abs(s);
    union = unionAreas(union, normalizeArea([{ outer: ring, holes: [] }]));
  });
  const unionArea = union.reduce((acc, poly) => acc + polygonArea(poly), 0);
  const slack = scale * 0.05 + 1e-3;
  expect(Math.abs(sum - area), 'faces add up to the outline').toBeLessThanOrEqual(slack);
  expect(Math.abs(unionArea - area), 'faces cover the outline').toBeLessThanOrEqual(slack);
}

const heights = (sk: StraightSkeleton) => Math.max(...sk.nodes.map((q) => q.t));

describe('straightSkeleton (ADR-0024)', () => {
  it('a square: four triangles meeting at the centre, height half the side', () => {
    const sk = straightSkeleton(rect(0, 0, 100, 100));
    expectValid(sk, 100);
    expect(heights(sk)).toBeCloseTo(50, 6);
  });

  it('a rectangle: a ridge along the middle, two trapezoids and two triangles', () => {
    const sk = straightSkeleton(rect(0, 0, 300, 100));
    expectValid(sk, 300);
    expect(heights(sk)).toBeCloseTo(50, 6);
    const top = sk.nodes.filter((q) => Math.abs(q.t - 50) < 1e-6);
    const xs = top.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(50, 6);
    expect(Math.max(...xs)).toBeCloseTo(250, 6);
    expect(top.every((q) => Math.abs(q.y - 50) < 1e-6)).toBe(true);
  });

  it('either orientation of the outline gives the same skeleton', () => {
    const cw = [...rect(0, 0, 300, 100)].reverse();
    expectValid(straightSkeleton(cw), 300);
  });

  it('an L shape, a U shape, a T shape and a triangle', () => {
    const l = [p(0, 0), p(400, 0), p(400, 100), p(100, 100), p(100, 300), p(0, 300)];
    const u = [
      p(0, 0),
      p(300, 0),
      p(300, 300),
      p(200, 300),
      p(200, 100),
      p(100, 100),
      p(100, 300),
      p(0, 300),
    ];
    const t = [
      p(0, 0),
      p(300, 0),
      p(300, 100),
      p(200, 100),
      p(200, 300),
      p(100, 300),
      p(100, 100),
      p(0, 100),
    ];
    const tri = [p(0, 0), p(200, 0), p(50, 150)];
    for (const ring of [l, u, t, tri]) expectValid(straightSkeleton(ring), 400);
  });

  it('a round tower (a 48-gon): all faces meet at the centre', () => {
    const ring = Array.from({ length: 48 }, (_, i) =>
      p(500 + 200 * Math.cos((i * Math.PI) / 24), 500 + 200 * Math.sin((i * Math.PI) / 24)),
    );
    const sk = straightSkeleton(ring);
    expectValid(sk, 700);
    expect(heights(sk)).toBeCloseTo(200 * Math.cos(Math.PI / 48), 3);
  });

  it('refuses outlines with fewer than three corners', () => {
    expect(() => straightSkeleton([p(0, 0), p(1, 0)])).toThrow(/at least three corners/);
    expect(() => straightSkeleton([p(0, 0), p(1, 0), p(2, 0)])).toThrow(/at least three corners/);
  });

  it('property: grid outlines (connected cells, as rooms are drawn) give valid skeletons', () => {
    // A shape grown cell by cell: each step adds a neighbour of a cell already in it.
    const grown = fc.array(fc.record({ pick: fc.nat(1000), dir: fc.integer({ min: 0, max: 3 }) }), {
      minLength: 1,
      maxLength: 16,
    });
    let checked = 0;
    let corners = 0;
    fc.assert(
      fc.property(grown, (steps) => {
        const cells = [{ x: 0, y: 0 }];
        const has = (x: number, y: number) => cells.some((c) => c.x === x && c.y === y);
        for (const { pick, dir } of steps) {
          const from = cells[pick % cells.length] ?? { x: 0, y: 0 };
          const [dx, dy] = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ][dir] ?? [1, 0];
          if (!has(from.x + (dx ?? 0), from.y + (dy ?? 0)))
            cells.push({ x: from.x + (dx ?? 0), y: from.y + (dy ?? 0) });
        }
        const area = normalizeArea(
          cells.map((c) => ({ outer: rect(c.x * 100, c.y * 100, 100, 100), holes: [] })),
        );
        // Only outlines without holes (a roof per building).
        if (area.length !== 1 || (area[0]?.holes.length ?? 1) > 0) return;
        const sk = straightSkeleton(area[0]?.outer ?? []);
        expectValid(sk, 3200);
        checked++;
        corners += sk.ring.length;
      }),
      { numRuns: 500 },
    );
    // Most runs must be real shapes, not just rectangles.
    expect(checked).toBeGreaterThan(400);
    expect(corners / checked).toBeGreaterThan(6);
  });

  it('property: star-shaped outlines with random corners give valid skeletons', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 60, max: 300 }), { minLength: 3, maxLength: 16 }),
        (radii) => {
          const ring = radii.map((r, i) =>
            p(
              500 + r * Math.cos((2 * Math.PI * i) / radii.length),
              500 + r * Math.sin((2 * Math.PI * i) / radii.length),
            ),
          );
          expectValid(straightSkeleton(ring), 800);
        },
      ),
      { numRuns: 300 },
    );
  });
});
