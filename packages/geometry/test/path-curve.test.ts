import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pathCurve } from '../src/path-curve';

const P = (x: number, y: number) => ({ x, y });

describe('pathCurve', () => {
  it('open paths start and end at their first and last points (clamped, as measured)', () => {
    const c = pathCurve([P(0, 0), P(100, 0), P(100, 100)], false, 0.5);
    expect(c[0]).toEqual(P(0, 0));
    expect(c[1]).toEqual(P(50, 0)); // straight to the first midpoint
    expect(c.at(-1)).toEqual(P(100, 100));
    expect(c.at(-2)).toEqual(P(100, 50));
  });

  it('passes through segment midpoints, not through the inner control points', () => {
    const c = pathCurve([P(0, 0), P(100, 0), P(100, 100)], false, 0.5);
    expect(c).toContainEqual(P(100, 50));
    expect(c).not.toContainEqual(P(100, 0));
    // The middle of the quadratic piece (50,0)–(100,0)–(100,50) at t = ½ is (87.5, 12.5).
    expect(c).toContainEqual(P(87.5, 12.5));
  });

  it('closed paths loop through all midpoints and do not repeat the start', () => {
    const square = [P(0, 0), P(100, 0), P(100, 100), P(0, 100)];
    const c = pathCurve(square, true, 0.5);
    for (const m of [P(50, 0), P(100, 50), P(50, 100), P(0, 50)]) expect(c).toContainEqual(m);
    expect(c[0]).toEqual(P(0, 50));
    expect(c.at(-1)).not.toEqual(c[0]);
  });

  it('ignores repeated points and handles short inputs', () => {
    expect(pathCurve([], false, 1)).toEqual([]);
    expect(pathCurve([P(1, 2)], false, 1)).toEqual([P(1, 2)]);
    expect(pathCurve([P(0, 0), P(5, 5), P(5, 5)], false, 1)).toEqual([P(0, 0), P(5, 5)]);
    expect(pathCurve([P(0, 0), P(10, 0), P(10, 10), P(0, 0)], true, 1)).toEqual(
      pathCurve([P(0, 0), P(10, 0), P(10, 10)], true, 1),
    );
  });

  it('property: points stay within the control box and the curve within the tolerance', () => {
    const pt = fc.record({
      x: fc.integer({ min: -500, max: 500 }),
      y: fc.integer({ min: -500, max: 500 }),
    });
    fc.assert(
      fc.property(fc.array(pt, { minLength: 3, maxLength: 8 }), fc.boolean(), (points, closed) => {
        const fine = pathCurve(points, closed, 0.5);
        const coarse = pathCurve(points, closed, 4);
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        for (const q of fine) {
          expect(q.x).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-9);
          expect(q.x).toBeLessThanOrEqual(Math.max(...xs) + 1e-9);
          expect(q.y).toBeGreaterThanOrEqual(Math.min(...ys) - 1e-9);
          expect(q.y).toBeLessThanOrEqual(Math.max(...ys) + 1e-9);
        }
        // Coarse vertices lie on the curve, so the fine polyline passes within its tolerance.
        const segs = fine.map((a, i) => [a, fine[(i + 1) % fine.length] ?? a] as const);
        if (!closed) segs.pop();
        for (const q of coarse) {
          const d = Math.min(
            ...segs.map(([a, b]) => {
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const l2 = dx * dx + dy * dy;
              const t =
                l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
              return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
            }),
          );
          expect(d).toBeLessThanOrEqual(0.5 + 1e-6);
        }
      }),
      { numRuns: 100 },
    );
  });
});
