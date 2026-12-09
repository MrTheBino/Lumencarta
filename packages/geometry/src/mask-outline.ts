import { normalizeArea } from './boolean';
import { item } from './item';
import type { Area, Point, Ring } from './types';

/**
 * Outer outlines of the opaque part of an alpha mask (one value per pixel, row by row), in mask
 * pixel coordinates (pixel (x, y) covers x…x+1, y…y+1). Pixels with alpha ≥ `threshold` are
 * opaque. The staircase outline is simplified (Douglas–Peucker) to within `tolerance` pixels.
 * Used for objects that block light (ADR-0016): holes do not matter, light cannot reach them.
 */
export function maskOutline(
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  threshold = 128,
  tolerance = 0.75,
): Ring[] {
  // Runs of opaque pixels per row, then one union: exact staircase polygons.
  const rects: Area[number][] = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const opaque = x < width && (alpha[y * width + x] ?? 0) >= threshold;
      if (opaque && start < 0) start = x;
      if (!opaque && start >= 0) {
        rects.push({
          outer: [
            { x: start, y },
            { x, y },
            { x, y: y + 1 },
            { x: start, y: y + 1 },
          ],
          holes: [],
        });
        start = -1;
      }
    }
  }
  if (rects.length === 0) return [];
  // A part too small for the tolerance keeps its exact outline instead of collapsing.
  return normalizeArea(rects).map((p) => {
    const simple = simplifyRing(p.outer, tolerance);
    return simple.length >= 3 ? simple : [...p.outer];
  });
}

/** Douglas–Peucker on a closed ring: keeps points that deviate more than `tolerance`. */
export function simplifyRing(ring: Ring, tolerance: number): Point[] {
  const n = ring.length;
  if (n <= 3) return [...ring];
  // Split at the point farthest from the first, so both halves are open polylines.
  const first = item(ring, 0);
  let far = 0;
  let best = -1;
  ring.forEach((p, i) => {
    const d = Math.hypot(p.x - first.x, p.y - first.y);
    if (d > best) {
      best = d;
      far = i;
    }
  });
  const a = simplifyLine(ring.slice(0, far + 1), tolerance);
  const b = simplifyLine([...ring.slice(far), first], tolerance);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function simplifyLine(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const a = item(points, 0);
  const b = item(points, points.length - 1);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  let index = 0;
  let max = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const p = item(points, i);
    const d =
      len > 0
        ? Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / len
        : Math.hypot(p.x - a.x, p.y - a.y);
    if (d > max) {
      max = d;
      index = i;
    }
  }
  if (max <= tolerance) return [a, b];
  const left = simplifyLine(points.slice(0, index + 1), tolerance);
  const right = simplifyLine(points.slice(index), tolerance);
  return [...left.slice(0, -1), ...right];
}
