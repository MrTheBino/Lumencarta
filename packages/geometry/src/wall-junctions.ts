import { item } from './item';
import { nearestOnPolyline } from './polyline';
import type { Point } from './types';

/**
 * Junctions of walls on one layer (UI-7, Lumencarta's own look; DungeonDraft draws every wall on
 * its own): where an open wall's end lies on another wall it is drawn without its end cap, under
 * that wall (a T); where two open walls end in one point they meet like a corner (an L).
 */

/** A wall centre line: a free wall (open or closed) or a room outline (closed). */
export interface WallLine {
  readonly id: string;
  readonly points: readonly Point[];
  readonly closed: boolean;
}

/** How one end of an open wall is drawn. */
export type WallEnd =
  /** A free end: square, with the end cap. */
  | { readonly kind: 'cap' }
  /** Ends on another wall's line (T): no cap, drawn under `host`. */
  | { readonly kind: 'tee'; readonly host: string }
  /**
   * Meets another wall's end (L): no cap. The wall drawn over the other (`over`) runs half its
   * thickness past the point, so the corner is closed.
   */
  | { readonly kind: 'corner'; readonly other: string; readonly over: boolean };

export interface WallEnds {
  readonly start: WallEnd;
  readonly end: WallEnd;
}

const CAP: WallEnd = { kind: 'cap' };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The ends of every open wall in `lines` (closed lines have none). `tolerance` (map pixels): how
 * far an end may be from another wall's end or line to count as joined. Lines are in drawing
 * order; of two walls meeting in a corner the later one is drawn over.
 */
export function wallJunctions(
  lines: readonly WallLine[],
  tolerance: number,
): Map<string, WallEnds> {
  const result = new Map<string, WallEnds>();
  const open = lines.filter((l) => !l.closed && l.points.length >= 2);
  const endsOf = (l: WallLine): [Point, Point] => [
    item(l.points, 0),
    item(l.points, l.points.length - 1),
  ];
  lines.forEach((line, index) => {
    if (line.closed || line.points.length < 2) return;
    const classify = (p: Point): WallEnd => {
      // A corner: another open wall ends here too.
      for (const other of open) {
        if (other === line) continue;
        if (endsOf(other).some((q) => dist(p, q) <= tolerance))
          return { kind: 'corner', other: other.id, over: index > lines.indexOf(other) };
      }
      // A tee: the end lies on another wall's line.
      let best: { host: string; offset: number } | null = null;
      for (const other of lines) {
        if (other === line || other.points.length < 2) continue;
        const near = nearestOnPolyline(other.points, other.closed, p);
        if (near.offset <= tolerance && (!best || near.offset < best.offset))
          best = { host: other.id, offset: near.offset };
      }
      return best ? { kind: 'tee', host: best.host } : CAP;
    };
    const [a, b] = endsOf(line);
    result.set(line.id, { start: classify(a), end: classify(b) });
  });
  return result;
}

/**
 * Drawing order of the given walls (IDs, in their original order) so that every wall is drawn
 * before the walls it ends on (tee hosts) and before the wall it meets from under (corner): those
 * cover its end. Stable; a cycle keeps the original order for the walls in it.
 */
export function wallDrawOrder(
  ids: readonly string[],
  junctions: ReadonlyMap<string, WallEnds>,
): string[] {
  const inSet = new Set(ids);
  const above = new Map<string, Set<string>>(); // id → walls that must be drawn after it
  for (const id of ids) {
    const ends = junctions.get(id);
    const after = new Set<string>();
    for (const end of ends ? [ends.start, ends.end] : []) {
      if (end.kind === 'tee' && inSet.has(end.host) && end.host !== id) after.add(end.host);
      if (end.kind === 'corner' && !end.over && inSet.has(end.other)) after.add(end.other);
    }
    above.set(id, after);
  }
  const order: string[] = [];
  const pending = [...ids];
  while (pending.length > 0) {
    // The first wall whose "must be below" walls are all placed (none waiting before it).
    const index = pending.findIndex((id) =>
      pending.every((other) => other === id || !(above.get(other)?.has(id) ?? false)),
    );
    const next = item(pending, index === -1 ? 0 : index);
    pending.splice(index === -1 ? 0 : index, 1);
    order.push(next);
  }
  return order;
}

/**
 * The line of a wall with its ends prolonged by `length` where `extendStart` / `extendEnd` (the
 * wall drawn over at a corner reaches past the corner point by half its thickness).
 */
export function extendEnds(
  points: readonly Point[],
  extendStart: boolean,
  extendEnd: boolean,
  length: number,
): Point[] {
  const out = [...points];
  if (out.length < 2 || length <= 0) return out;
  const push = (from: Point, to: Point): Point => {
    const d = dist(from, to);
    if (d === 0) return to;
    return { x: to.x + ((to.x - from.x) / d) * length, y: to.y + ((to.y - from.y) / d) * length };
  };
  if (extendStart) out[0] = push(item(out, 1), item(out, 0));
  if (extendEnd) out[out.length - 1] = push(item(out, out.length - 2), item(out, out.length - 1));
  return out;
}
