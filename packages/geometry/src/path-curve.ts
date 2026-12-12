import type { Point } from './types';

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Drops consecutive duplicates (DungeonDraft stores the last point of open paths twice). */
function dedupe(points: readonly Point[], closed: boolean): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last?.x !== p.x || last.y !== p.y) out.push(p);
  }
  const first = out[0];
  const last = out.at(-1);
  if (closed && out.length > 1 && first && first.x === last?.x && first.y === last.y) out.pop();
  return out;
}

/** Points of the quadratic Bézier a–c–b, without `a`, flattened to `tolerance` map pixels. */
function quadratic(a: Point, c: Point, b: Point, tolerance: number, out: Point[]): void {
  // The chord deviates from the curve by at most |a − 2c + b| / 4; n segments divide that by n².
  const dev = Math.hypot(a.x - 2 * c.x + b.x, a.y - 2 * c.y + b.y) / 4;
  const n = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(dev / Math.max(tolerance, 1e-6)))));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    });
  }
}

/**
 * The centre line of a path (measured in DungeonDraft: docs/behavior/dungeondraft-terrain.md): the
 * quadratic uniform B-spline with the points as control points, i.e. quadratic pieces between
 * segment midpoints with the point in between as control. Closed paths loop; open paths are
 * clamped: straight from the first point to the first midpoint and from the last midpoint to the
 * last point. Returns a polyline within `tolerance` of the curve.
 *
 * `smoothness` below 1 (Lumencarta's own, phase 17) rounds less: each corner's curve then starts
 * and ends that share of the way to the segment midpoints; 0 gives straight pieces with corners.
 */
export function pathCurve(
  points: readonly Point[],
  closed: boolean,
  tolerance: number,
  smoothness = 1,
): Point[] {
  const p = dedupe(points, closed);
  const n = p.length;
  const first = p[0];
  if (!first) return [];
  if (n < 3) return [...p];
  const at = (i: number): Point => p[((i % n) + n) % n] ?? first;
  if (smoothness < 1) return tighterCurve(p, first, closed, tolerance, Math.max(0, smoothness));
  const out: Point[] = [];
  if (closed) {
    const start = mid(at(-1), at(0));
    out.push(start);
    for (let i = 0; i < n; i++)
      quadratic(mid(at(i - 1), at(i)), at(i), mid(at(i), at(i + 1)), tolerance, out);
    out.pop(); // the last point equals the start
    return out;
  }
  out.push(first, mid(first, at(1)));
  for (let i = 1; i < n - 1; i++)
    quadratic(mid(at(i - 1), at(i)), at(i), mid(at(i), at(i + 1)), tolerance, out);
  out.push(at(n - 1));
  return out;
}

function tighterCurve(
  p: readonly Point[],
  first: Point,
  closed: boolean,
  tolerance: number,
  smoothness: number,
): Point[] {
  if (smoothness === 0) return [...p];
  const n = p.length;
  const at = (i: number): Point => p[((i % n) + n) % n] ?? first;
  const toward = (a: Point, b: Point): Point => ({
    x: a.x + ((b.x - a.x) / 2) * smoothness,
    y: a.y + ((b.y - a.y) / 2) * smoothness,
  });
  const out: Point[] = closed ? [] : [first];
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const start = toward(at(i), at(i - 1));
    out.push(start);
    quadratic(start, at(i), toward(at(i), at(i + 1)), tolerance, out);
  }
  if (!closed) out.push(at(n - 1));
  return out;
}
