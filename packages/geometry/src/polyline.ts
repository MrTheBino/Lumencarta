import { item } from './item';
import type { Point } from './types';

/** Length of a polyline; a closed one includes the edge from the last point back to the first. */
export function polylineLength(points: readonly Point[], closed: boolean): number {
  let total = 0;
  const n = points.length;
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const a = item(points, i);
    const b = item(points, (i + 1) % n);
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

export interface PolylinePoint {
  readonly point: Point;
  /** Unit vector along the line at that point. */
  readonly tangent: Point;
  /** Index of the segment the point lies on. */
  readonly segment: number;
  /** Distance along the line from its first point. */
  readonly distance: number;
}

/**
 * The point at distance `d` along the line. Closed lines wrap around; open lines clamp to their
 * ends. Zero-length segments are skipped.
 */
export function pointAtDistance(
  points: readonly Point[],
  closed: boolean,
  d: number,
): PolylinePoint {
  const n = points.length;
  const total = polylineLength(points, closed);
  let rest = closed && total > 0 ? ((d % total) + total) % total : Math.max(0, Math.min(d, total));
  const segments = closed ? n : n - 1;
  let last: PolylinePoint = {
    point: item(points, 0),
    tangent: { x: 1, y: 0 },
    segment: 0,
    distance: 0,
  };
  let start = 0;
  for (let i = 0; i < segments; i++) {
    const a = item(points, i);
    const b = item(points, (i + 1) % n);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const tangent = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    if (rest <= len) {
      return {
        point: { x: a.x + tangent.x * rest, y: a.y + tangent.y * rest },
        tangent,
        segment: i,
        distance: start + rest,
      };
    }
    rest -= len;
    start += len;
    last = { point: b, tangent, segment: i, distance: start };
  }
  return last;
}

export interface NearestPoint extends PolylinePoint {
  /** Euclidean distance from the query point to the line. */
  readonly offset: number;
}

/** The point on the line nearest to `p`. */
export function nearestOnPolyline(
  points: readonly Point[],
  closed: boolean,
  p: Point,
): NearestPoint {
  const n = points.length;
  const segments = closed ? n : n - 1;
  let best: NearestPoint | undefined;
  let start = 0;
  for (let i = 0; i < segments; i++) {
    const a = item(points, i);
    const b = item(points, (i + 1) % n);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const tangent = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const t = Math.max(0, Math.min(len, (p.x - a.x) * tangent.x + (p.y - a.y) * tangent.y));
    const point = { x: a.x + tangent.x * t, y: a.y + tangent.y * t };
    const offset = Math.hypot(p.x - point.x, p.y - point.y);
    if (!best || offset < best.offset)
      best = { point, tangent, segment: i, distance: start + t, offset };
    start += len;
  }
  return (
    best ?? {
      point: item(points, 0),
      tangent: { x: 1, y: 0 },
      segment: 0,
      distance: 0,
      offset: Math.hypot(p.x - item(points, 0).x, p.y - item(points, 0).y),
    }
  );
}

/** The part of a line between two distances (start < end; closed lines may wrap past their end). */
export function subPolyline(
  points: readonly Point[],
  closed: boolean,
  start: number,
  end: number,
): Point[] {
  const total = polylineLength(points, closed);
  const out: Point[] = [pointAtDistance(points, closed, start).point];
  // Vertices strictly inside (start, end), walking forward and wrapping for closed lines.
  const n = points.length;
  let acc = 0;
  const vertexDistances: { d: number; p: Point }[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = item(points, i);
    const b = item(points, (i + 1) % n);
    acc += Math.hypot(b.x - a.x, b.y - a.y);
    if (closed || i < n - 2) vertexDistances.push({ d: acc, p: b });
  }
  const laps = closed ? [0, total] : [0];
  for (const lap of laps) {
    for (const v of vertexDistances) {
      const d = v.d + lap;
      if (d > start + 1e-9 && d < end - 1e-9) out.push(v.p);
    }
  }
  out.push(pointAtDistance(points, closed, end).point);
  return out;
}

export interface Interval {
  readonly start: number;
  readonly end: number;
}

export interface LinePiece {
  readonly points: Point[];
  readonly closed: boolean;
}

/**
 * The pieces of a line left after cutting out `intervals` (distances along the line; for closed
 * lines they may extend below 0 or past the length and wrap). Without cuts a closed line stays one
 * closed piece; every cut piece is open.
 */
export function cutPolyline(
  points: readonly Point[],
  closed: boolean,
  intervals: readonly Interval[],
): LinePiece[] {
  const total = polylineLength(points, closed);
  if (total === 0) return [];
  // Normalise to [0, total), splitting wrapped intervals, then merge overlaps.
  const cuts: Interval[] = [];
  for (const iv of intervals) {
    if (!(iv.end > iv.start)) continue;
    if (iv.end - iv.start >= total) return [];
    if (closed) {
      const s = ((iv.start % total) + total) % total;
      const e = s + (iv.end - iv.start);
      if (e <= total) cuts.push({ start: s, end: e });
      else cuts.push({ start: s, end: total }, { start: 0, end: e - total });
    } else {
      cuts.push({ start: Math.max(0, iv.start), end: Math.min(total, iv.end) });
    }
  }
  if (cuts.length === 0) return [{ points: [...points], closed }];
  cuts.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const c of cuts) {
    const last = merged.at(-1);
    if (last && c.start <= last.end)
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, c.end) };
    else merged.push(c);
  }
  // Kept intervals: the complement within [0, total).
  const kept: Interval[] = [];
  let cursor = 0;
  for (const m of merged) {
    if (m.start > cursor) kept.push({ start: cursor, end: m.start });
    cursor = Math.max(cursor, m.end);
  }
  if (cursor < total) kept.push({ start: cursor, end: total });
  // On a closed line, the piece at the end and the piece at the start are one piece across 0.
  if (closed && kept.length >= 2) {
    const first = item(kept, 0);
    const last = item(kept, kept.length - 1);
    if (first.start === 0 && last.end === total) {
      kept.shift();
      kept[kept.length - 1] = { start: last.start, end: total + first.end };
    }
  }
  return kept
    .filter((k) => k.end - k.start > 1e-6)
    .map((k) => ({ points: subPolyline(points, closed, k.start, k.end), closed: false }));
}
