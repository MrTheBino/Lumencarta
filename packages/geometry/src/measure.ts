import { item } from './item';
import type { Area, Point, Polygon, Ring } from './types';

/** Signed area of a ring (shoelace formula); positive for one orientation, negative for the other. */
export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = item(ring, i);
    const b = item(ring, (i + 1) % ring.length);
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Area of a polygon: outer minus holes (always ≥ 0). */
export function polygonArea(polygon: Polygon): number {
  return (
    Math.abs(signedArea(polygon.outer)) -
    polygon.holes.reduce((sum, h) => sum + Math.abs(signedArea(h)), 0)
  );
}

export function areaOf(area: Area): number {
  return area.reduce((sum, p) => sum + polygonArea(p), 0);
}

/** All rings of an area (outer rings and holes): the lines room walls are drawn along. */
export function ringsOf(area: Area): Ring[] {
  return area.flatMap((p) => [p.outer, ...p.holes]);
}

/**
 * True if any two non-adjacent edges of the ring cross or touch (a valid simple ring has none).
 * O(n²); for validation and tests.
 */
export function ringSelfIntersects(ring: Ring): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a1 = item(ring, i);
    const a2 = item(ring, (i + 1) % n);
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue; // adjacent edges share a point
      const b1 = item(ring, j);
      const b2 = item(ring, (j + 1) % n);
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function orientation(p: Point, q: Point, r: Point): number {
  const v = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  return v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0;
}

function onSegment(p: Point, q: Point, r: Point): boolean {
  return (
    q.x <= Math.max(p.x, r.x) &&
    q.x >= Math.min(p.x, r.x) &&
    q.y <= Math.max(p.y, r.y) &&
    q.y >= Math.min(p.y, r.y)
  );
}

export function segmentsIntersect(p1: Point, q1: Point, p2: Point, q2: Point): boolean {
  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

/** True if `p` lies inside the ring (even-odd rule; points exactly on an edge may go either way). */
export function pointInRing(ring: Ring, p: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = item(ring, i);
    const b = item(ring, j);
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

/** True if `p` lies inside the area: inside an outer ring and not inside one of its holes. */
export function pointInArea(area: Area, p: Point): boolean {
  return area.some(
    (poly) => pointInRing(poly.outer, p) && !poly.holes.some((h) => pointInRing(h, p)),
  );
}

/** Distance from `p` to the nearest edge of any ring of the area (0 on an edge). */
export function distanceToEdges(area: Area, p: Point): number {
  let best = Infinity;
  for (const ring of ringsOf(area)) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
    }
  }
  return best;
}
