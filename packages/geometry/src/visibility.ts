import type { Point } from './types';

/** A segment that blocks light (a wall piece, a closed door). */
export interface Segment {
  readonly a: Point;
  readonly b: Point;
}

/** Distance from p to the segment a–b. */
function segmentDistance(p: Point, s: Segment): number {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - s.a.x - t * dx, p.y - s.a.y - t * dy);
}

/** Distance along the ray (origin, direction) to the segment, or Infinity if it misses. */
function rayHit(origin: Point, dir: Point, s: Segment): number {
  const ex = s.b.x - s.a.x;
  const ey = s.b.y - s.a.y;
  const denom = dir.x * ey - dir.y * ex;
  if (Math.abs(denom) < 1e-12) return Infinity; // parallel
  const ox = s.a.x - origin.x;
  const oy = s.a.y - origin.y;
  const t = (ox * ey - oy * ex) / denom; // along the ray
  const u = (ox * dir.y - oy * dir.x) / denom; // along the segment
  return t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
}

/**
 * The area lit by a point light within `radius`: an angular sweep that casts rays towards every
 * segment end (and just beside it) and around the circle every `arcStep` radians, keeping the
 * nearest blocking hit. Returns the polygon's points in angle order (counter-clockwise in maths
 * terms, clockwise on screen with y down).
 */
export function visibilityPolygon(
  origin: Point,
  radius: number,
  segments: readonly Segment[],
  arcStep = Math.PI / 48,
): Point[] {
  if (!(radius > 0)) return [];
  const near = segments.filter((s) => segmentDistance(origin, s) < radius);
  const angles: number[] = [];
  const steps = Math.max(8, Math.ceil((2 * Math.PI) / arcStep));
  for (let i = 0; i < steps; i++) angles.push((i / steps) * 2 * Math.PI - Math.PI);
  const eps = 1e-5;
  for (const s of near) {
    for (const end of [s.a, s.b]) {
      const a = Math.atan2(end.y - origin.y, end.x - origin.x);
      angles.push(a - eps, a, a + eps);
    }
  }
  const sorted = angles.map((a) => Math.atan2(Math.sin(a), Math.cos(a))).sort((x, y) => x - y);
  const out: Point[] = [];
  let last: number | undefined;
  for (const angle of sorted) {
    if (last !== undefined && angle - last < 1e-12) continue;
    last = angle;
    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    let t = radius;
    for (const s of near) t = Math.min(t, rayHit(origin, dir, s));
    out.push({ x: origin.x + dir.x * t, y: origin.y + dir.y * t });
  }
  return out;
}
