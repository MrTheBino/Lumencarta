import { pointInArea } from './measure';
import type { Area, Point } from './types';

/** Something to keep away from: a line of some width, an area, or both. */
export interface Obstacle {
  /** Lines (an area's outlines included). */
  readonly lines: readonly { readonly points: readonly Point[]; readonly closed: boolean }[];
  /** Half the width of the lines. */
  readonly radius: number;
  /** The inside, when it counts too. */
  readonly area?: Area;
}

/** A rectangle turned around its centre, e.g. a placed image; width and height 0: a point. */
export interface TurnedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Degrees, clockwise on screen. */
  readonly rotation: number;
}

/** A piece of a line; boxes closer to it than `reach` touch the obstacle. */
interface Piece {
  readonly a: Point;
  readonly b: Point;
  readonly reach: number;
}

/**
 * Answers quickly whether a box touches any of many obstacles or comes closer than `distance` to
 * one. Line pieces lie in a grid of buckets, so only those near the box are measured.
 */
export class ObstacleIndex {
  readonly #buckets = new Map<string, Piece[]>();
  readonly #areas: { area: Area; x0: number; y0: number; x1: number; y1: number }[] = [];

  /** `bucket`: the size of a bucket; about the size of the boxes asked for. */
  constructor(
    obstacles: readonly Obstacle[],
    distance: number,
    private readonly bucket: number,
  ) {
    for (const { lines, radius, area } of obstacles) {
      const reach = radius + distance;
      for (const { points, closed } of lines)
        points.forEach((a, i) => {
          const b = points[i + 1] ?? (closed ? points[0] : points.length === 1 ? a : undefined);
          if (b) this.#addLine(a, b, reach);
        });
      if (!area) continue;
      const all = area.flatMap((p) => p.outer);
      if (all.length === 0) continue;
      this.#areas.push({
        area,
        x0: Math.min(...all.map((p) => p.x)),
        y0: Math.min(...all.map((p) => p.y)),
        x1: Math.max(...all.map((p) => p.x)),
        y1: Math.max(...all.map((p) => p.y)),
      });
    }
  }

  /** Whether the box touches an obstacle or lies closer to one than the distance. */
  touches(box: TurnedBox): boolean {
    const angle = (box.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = box.width / 2;
    const h = box.height / 2;
    const spanX = Math.abs(w * cos) + Math.abs(h * sin);
    const spanY = Math.abs(w * sin) + Math.abs(h * cos);
    // In the box's own directions it is a plain rectangle around 0, 0.
    const local = (p: Point): Point => {
      const x = p.x - box.x;
      const y = p.y - box.y;
      return { x: x * cos + y * sin, y: y * cos - x * sin };
    };
    const at = this.#range(box.x - spanX, box.y - spanY, box.x + spanX, box.y + spanY);
    for (let j = at.j0; j <= at.j1; j++)
      for (let i = at.i0; i <= at.i1; i++)
        for (const piece of this.#buckets.get(`${String(i)},${String(j)}`) ?? [])
          if (segmentToBox(local(piece.a), local(piece.b), w, h) < piece.reach) return true;
    // No outline is near: the box lies completely inside or outside of each area.
    return this.#areas.some(
      (o) =>
        box.x >= o.x0 &&
        box.x <= o.x1 &&
        box.y >= o.y0 &&
        box.y <= o.y1 &&
        pointInArea(o.area, box),
    );
  }

  #addLine(a: Point, b: Point, reach: number): void {
    // Short pieces, so a long slanted line does not fill the buckets of its whole box.
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (2 * this.bucket)));
    const at = (k: number): Point => ({
      x: a.x + ((b.x - a.x) * k) / n,
      y: a.y + ((b.y - a.y) * k) / n,
    });
    for (let k = 0; k < n; k++) {
      // A box that only touches (reach 0) counts as touching.
      const piece = { a: at(k), b: at(k + 1), reach: Math.max(reach, 1e-6) };
      const r = this.#range(
        Math.min(piece.a.x, piece.b.x) - reach,
        Math.min(piece.a.y, piece.b.y) - reach,
        Math.max(piece.a.x, piece.b.x) + reach,
        Math.max(piece.a.y, piece.b.y) + reach,
      );
      for (let j = r.j0; j <= r.j1; j++)
        for (let i = r.i0; i <= r.i1; i++) {
          const key = `${String(i)},${String(j)}`;
          const list = this.#buckets.get(key);
          if (list) list.push(piece);
          else this.#buckets.set(key, [piece]);
        }
    }
  }

  #range(x0: number, y0: number, x1: number, y1: number) {
    const at = (v: number) => Math.floor(v / this.bucket);
    return { i0: at(x0), j0: at(y0), i1: at(x1), j1: at(y1) };
  }
}

/** Distance between the segment a–b and the rectangle from (−w, −h) to (w, h); 0 if they touch. */
function segmentToBox(a: Point, b: Point, w: number, h: number): number {
  if (crossesBox(a, b, w, h)) return 0;
  const toBox = (p: Point) =>
    Math.hypot(Math.max(0, Math.abs(p.x) - w), Math.max(0, Math.abs(p.y) - h));
  let best = Math.min(toBox(a), toBox(b));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return best;
  for (const x of [-w, w])
    for (const y of [-h, h]) {
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
      best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    }
  return best;
}

/** Whether part of the segment a–b lies in the rectangle (Liang–Barsky clipping). */
function crossesBox(a: Point, b: Point, w: number, h: number): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, half] of [
    [a.x, b.x - a.x, w],
    [a.y, b.y - a.y, h],
  ] as const) {
    if (d === 0) {
      if (Math.abs(p) > half) return false;
      continue;
    }
    const u = (-half - p) / d;
    const v = (half - p) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}
