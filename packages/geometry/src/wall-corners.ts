import type { Point } from './types';

/** A place for a post (UI-12): a wall corner or an open wall end, with its wall's direction. */
export interface WallCorner {
  readonly x: number;
  readonly y: number;
  /** Direction of the outgoing wall in radians (clockwise from +x on screen). */
  readonly angle: number;
}

/**
 * The corners of a wall line where it turns by at least `minTurn` degrees, and the ends of an
 * open line. Repeated points are skipped. Pure.
 */
export function wallCorners(points: readonly Point[], closed: boolean, minTurn = 30): WallCorner[] {
  const pts: Point[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (last?.x !== p.x || last.y !== p.y) pts.push(p);
  }
  if (closed && pts.length > 1 && at(pts, 0).x === at(pts, -1).x && at(pts, 0).y === at(pts, -1).y)
    pts.pop();
  const n = pts.length;
  if (n < 2) return [];
  const dir = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
  const out: WallCorner[] = [];
  const limit = (minTurn * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const p = at(pts, i);
    const prev = at(pts, i - 1);
    const next = at(pts, i + 1);
    if (!closed && i === 0) {
      out.push({ x: p.x, y: p.y, angle: dir(p, next) });
      continue;
    }
    if (!closed && i === n - 1) {
      out.push({ x: p.x, y: p.y, angle: dir(prev, p) });
      continue;
    }
    const a = dir(prev, p);
    const b = dir(p, next);
    let turn = Math.abs(b - a);
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    if (turn >= limit) out.push({ x: p.x, y: p.y, angle: b });
  }
  return out;
}

function at(list: readonly Point[], i: number): Point {
  const v = list[((i % list.length) + list.length) % list.length];
  if (!v) throw new Error('wallCorners: empty line.');
  return v;
}
