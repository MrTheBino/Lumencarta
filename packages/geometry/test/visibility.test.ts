import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pointInRing, signedArea } from '../src/measure';
import { visibilityPolygon, type Segment } from '../src/visibility';

const P = (x: number, y: number) => ({ x, y });

/** True if the segments p–q and s intersect (proper or touching). */
function crosses(p: { x: number; y: number }, q: { x: number; y: number }, s: Segment): boolean {
  const o = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number },
  ) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  return o(p, q, s.a) !== o(p, q, s.b) && o(s.a, s.b, p) !== o(s.a, s.b, q);
}

describe('visibilityPolygon', () => {
  it('is a full circle without walls', () => {
    const poly = visibilityPolygon(P(0, 0), 100, [], Math.PI / 32);
    expect(poly.length).toBe(64);
    for (const p of poly) expect(Math.hypot(p.x, p.y)).toBeCloseTo(100, 6);
    expect(Math.abs(signedArea(poly))).toBeGreaterThan(Math.PI * 100 * 100 * 0.99);
  });

  it('a wall casts a shadow; points behind it are not lit, points beside it are', () => {
    const wall = { a: P(50, -30), b: P(50, 30) };
    const poly = visibilityPolygon(P(0, 0), 100, [wall]);
    expect(pointInRing(poly, P(80, 0))).toBe(false); // behind the wall
    expect(pointInRing(poly, P(40, 0))).toBe(true); // in front of it
    expect(pointInRing(poly, P(70, 55))).toBe(true); // beside the shadow (38°; the shadow starts at 31°)
    // The shadow edge passes exactly through the wall ends.
    expect(poly.some((p) => Math.hypot(p.x - 50, p.y - 30) < 1e-6)).toBe(true);
  });

  it('a light inside a closed room lights exactly the room', () => {
    const room: Segment[] = [
      { a: P(-10, -10), b: P(10, -10) },
      { a: P(10, -10), b: P(10, 10) },
      { a: P(10, 10), b: P(-10, 10) },
      { a: P(-10, 10), b: P(-10, -10) },
    ];
    const poly = visibilityPolygon(P(2, 3), 100, room);
    expect(Math.abs(signedArea(poly))).toBeCloseTo(400, 3);
    expect(visibilityPolygon(P(0, 0), 0, room)).toEqual([]);
  });

  it('property: lit points never lie behind a wall, and all lie within the radius', () => {
    const pt = fc.record({
      x: fc.integer({ min: -200, max: 200 }),
      y: fc.integer({ min: -200, max: 200 }),
    });
    const seg = fc.record({ a: pt, b: pt }).filter((s) => s.a.x !== s.b.x || s.a.y !== s.b.y);
    fc.assert(
      fc.property(
        fc.array(seg, { maxLength: 8 }),
        fc.integer({ min: 20, max: 300 }),
        pt,
        (walls, radius, probe) => {
          const origin = P(0.5, 0.25); // off the integer grid, so no wall passes through it
          const poly = visibilityPolygon(origin, radius, walls);
          for (const p of poly)
            expect(Math.hypot(p.x - origin.x, p.y - origin.y)).toBeLessThanOrEqual(radius + 1e-6);
          // A probe point that is inside the polygon (clearly, not on its edge) is visible.
          const shrink = {
            x: origin.x + (probe.x - origin.x) * 0.999,
            y: origin.y + (probe.y - origin.y) * 0.999,
          };
          if (
            Math.hypot(probe.x - origin.x, probe.y - origin.y) < radius * 0.95 &&
            pointInRing(poly, shrink)
          ) {
            const blocked = walls.some((w) => crosses(origin, shrink, w));
            expect(blocked).toBe(false);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
