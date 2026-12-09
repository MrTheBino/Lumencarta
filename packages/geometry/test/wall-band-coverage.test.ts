import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { wallBand } from '../src/wall-band';
import type { Point } from '../src/types';

/** True if `p` lies inside one of the band's triangles (edges included, with a small margin). */
function covered(band: ReturnType<typeof wallBand>, p: Point): boolean {
  const v = (i: number): Point => ({
    x: band.positions[2 * i] ?? 0,
    y: band.positions[2 * i + 1] ?? 0,
  });
  for (let t = 0; t + 2 < band.indices.length; t += 3) {
    const a = v(band.indices[t] ?? 0);
    const b = v(band.indices[t + 1] ?? 0);
    const c = v(band.indices[t + 2] ?? 0);
    const s = (p1: Point, p2: Point) => (p2.x - p1.x) * (p.y - p1.y) - (p2.y - p1.y) * (p.x - p1.x);
    const d1 = s(a, b);
    const d2 = s(b, c);
    const d3 = s(c, a);
    const eps = 1e-6;
    const neg = d1 < -eps || d2 < -eps || d3 < -eps;
    const pos = d1 > eps || d2 > eps || d3 > eps;
    if (!(neg && pos)) return true;
  }
  return false;
}

describe('wallBand coverage', () => {
  it('leaves no gap at a corner (regression: cracks between segments of paths)', () => {
    // A gentle bend, like a flattened path curve.
    const band = wallBand(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 200, y: 20 },
      ],
      false,
      {
        thickness: 40,
        join: 'mitre',
      },
    );
    // Points across the band right at the corner.
    for (let v = -19; v <= 19; v += 1)
      expect(covered(band, { x: 100, y: v }), `v=${String(v)}`).toBe(true);
  });

  it('property: every point within the band near a polyline vertex is covered', () => {
    const pt = fc.record({
      x: fc.integer({ min: 0, max: 1000 }),
      y: fc.integer({ min: 0, max: 1000 }),
    });
    fc.assert(
      fc.property(
        fc.array(pt, { minLength: 3, maxLength: 6 }),
        fc.constantFrom('bevel' as const, 'mitre' as const),
        (points, join) => {
          // Keep segments long compared to the thickness and angles moderate (paths and walls).
          for (let i = 1; i < points.length; i++) {
            const a = points[i - 1];
            const b = points[i];
            if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 120) return;
          }
          for (let i = 1; i + 1 < points.length; i++) {
            const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
            if (!a || !b || !c) return;
            const d1 = Math.atan2(b.y - a.y, b.x - a.x);
            const d2 = Math.atan2(c.y - b.y, c.x - b.x);
            const turn = Math.abs(Math.atan2(Math.sin(d2 - d1), Math.cos(d2 - d1)));
            if (turn > 1.2) return;
          }
          const half = 15;
          const band = wallBand(points, false, { thickness: 2 * half, join });
          for (let i = 1; i + 1 < points.length; i++) {
            const corner = points[i];
            const prev = points[i - 1];
            if (!corner || !prev) continue;
            const len = Math.hypot(corner.x - prev.x, corner.y - prev.y);
            const n = { x: -(corner.y - prev.y) / len, y: (corner.x - prev.x) / len };
            for (const f of [-0.9, -0.5, 0, 0.5, 0.9]) {
              const p = { x: corner.x + n.x * f * half, y: corner.y + n.y * f * half };
              expect(covered(band, p)).toBe(true);
            }
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
