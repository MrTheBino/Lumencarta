import type { Point, Polygon } from './types';

/**
 * Curve flattening tolerance in DungeonDraft units (256 per cell): the largest distance between a
 * curve and its straight segments. 1.61 reproduces DungeonDraft's 28 segments for a circle of one
 * cell radius (docs/behavior/dungeondraft-walls.md, M5).
 */
export const DEFAULT_CURVE_TOLERANCE_DD = 256 * (1 - Math.cos(Math.PI / 28));

/** Tolerance in map pixels for a map with `cellSizePx` pixels per cell. */
export function curveTolerancePx(
  cellSizePx: number,
  toleranceDd = DEFAULT_CURVE_TOLERANCE_DD,
): number {
  return (toleranceDd * cellSizePx) / 256;
}

/** Number of segments so a circle of `radius` deviates at most `tolerance` from its polygon. */
export function circleSegments(radius: number, tolerance: number): number {
  if (radius <= tolerance) return 8;
  const n = Math.PI / Math.acos(1 - tolerance / radius);
  return Math.max(8, Math.min(4096, Math.ceil(n - 1e-9)));
}

export function rectangle(x: number, y: number, width: number, height: number): Polygon {
  return {
    outer: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ],
    holes: [],
  };
}

/** Ellipse (or circle when rx = ry) centred on (cx, cy); segment count from the larger radius. */
export function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tolerance: number,
): Polygon {
  const n = circleSegments(Math.max(rx, ry), tolerance);
  const outer: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    outer.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  return { outer, holes: [] };
}

export function polygon(points: readonly Point[]): Polygon {
  return { outer: [...points], holes: [] };
}

/**
 * Flattens a cubic Bézier curve into points (including both ends), subdividing until each piece
 * is flat within `tolerance`.
 */
export function flattenCubic(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  tolerance: number,
): Point[] {
  const out: Point[] = [p0];
  const recurse = (a: Point, b: Point, c: Point, d: Point, depth: number): void => {
    // Flatness: distance of the control points from the chord a–d.
    const dx = d.x - a.x;
    const dy = d.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const d1 = Math.abs((b.x - a.x) * dy - (b.y - a.y) * dx) / len;
    const d2 = Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / len;
    if (depth >= 16 || Math.max(d1, d2) <= tolerance) {
      out.push(d);
      return;
    }
    const ab = mid(a, b);
    const bc = mid(b, c);
    const cd = mid(c, d);
    const abc = mid(ab, bc);
    const bcd = mid(bc, cd);
    const m = mid(abc, bcd);
    recurse(a, ab, abc, m, depth + 1);
    recurse(m, bcd, cd, d, depth + 1);
  };
  recurse(p0, p1, p2, p3, 0);
  return out;
}

/**
 * Flattens a closed path of cubic Bézier segments given as anchor points with handles, e.g. from a
 * curve tool: each anchor has `in` and `out` control points.
 */
export function flattenClosedCurve(
  anchors: readonly { readonly point: Point; readonly in: Point; readonly out: Point }[],
  tolerance: number,
): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    if (!a || !b) continue;
    out.push(...flattenCubic(a.point, a.out, b.in, b.point, tolerance).slice(0, -1));
  }
  return out;
}

function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
