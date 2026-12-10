/**
 * UI-8: when a new room merges with existing rooms, doors on the seam – where the new shape meets
 * an existing room – stay where they are, in a piece of free wall across the opening (like the
 * door walls of `generate_rooms`).
 */
import { pointInArea, ringsOf, type Area, type Point } from '@lumencarta/geometry';
import { hostLine, isPortalElement, type PortalElement } from '../../elements/portal';
import type { RoomElement } from '../../elements/structure';
import type { Element } from '../../model/types';

/** A door on the seam and the opening it stands in (the part of its wall the new shape meets). */
export interface SeamDoor {
  readonly portal: PortalElement;
  /** The room it was on (its wall texture and join go to the new wall piece). */
  readonly room: RoomElement;
  /** Ends of the wall piece across the opening, in the direction of the old wall. */
  readonly a: Point;
  readonly b: Point;
  /** The door's distance along the wall piece (its centre stays where it was). */
  readonly at: number;
}

/** Distance (map pixels) at which the sides of a wall are probed. */
const PROBE_PX = 2;

/**
 * The doors and windows of `rooms` that stand on the seam with `added`: the new shape lies just
 * outside their wall, but does not reach half a cell into their room (then it was drawn over the
 * door, which goes as before).
 */
export function seamDoors(
  elements: readonly Element[],
  rooms: readonly RoomElement[],
  added: Area,
  cellSizePx: number,
): SeamDoor[] {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const out: SeamDoor[] = [];
  for (const portal of elements.filter(isPortalElement)) {
    const room = byId.get(portal.host.element);
    const line = room ? hostLine(room, portal.host.ring) : undefined;
    if (!room || !line) continue;
    const segment = segmentAt(line.points, portal.at);
    if (!segment) continue;
    const { a, dir, along } = segment;
    const centre = { x: a.x + dir.x * along, y: a.y + dir.y * along };
    // The normal pointing out of the room.
    let n = { x: -dir.y, y: dir.x };
    if (pointInArea(room.polygons, offset(centre, n, PROBE_PX))) n = { x: -n.x, y: -n.y };
    const outside = (t: number) =>
      pointInArea(added, offset({ x: a.x + dir.x * t, y: a.y + dir.y * t }, n, PROBE_PX));
    if (!outside(along)) continue;
    if (pointInArea(added, offset(centre, n, -cellSizePx / 2))) continue; // drawn over the door
    // The opening: as far along the wall as the new shape lies just outside it, up to where a
    // line beside the wall crosses the shape's outline (or the wall piece ends).
    const length = segment.length;
    const crossings = crossingsAlong(offset(a, n, PROBE_PX), dir, added);
    let from = Math.max(0, ...crossings.filter((t) => t <= along));
    let to = Math.min(length, ...crossings.filter((t) => t >= along));
    // At least the door itself.
    from = Math.max(0, Math.min(from, along - portal.width / 2));
    to = Math.min(length, Math.max(to, along + portal.width / 2));
    out.push({
      portal,
      room,
      a: { x: a.x + dir.x * from, y: a.y + dir.y * from },
      b: { x: a.x + dir.x * to, y: a.y + dir.y * to },
      at: along - from,
    });
  }
  return out;
}

const offset = (p: Point, n: Point, d: number): Point => ({ x: p.x + n.x * d, y: p.y + n.y * d });

/** Where the line `o + dir · t` crosses an edge of the area, as values of t. */
function crossingsAlong(o: Point, dir: Point, area: Area): number[] {
  const out: number[] = [];
  for (const ring of ringsOf(area)) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      if (!p || !q) continue;
      const e = { x: q.x - p.x, y: q.y - p.y };
      const denom = dir.x * e.y - dir.y * e.x;
      if (Math.abs(denom) < 1e-12) continue; // parallel
      const w = { x: p.x - o.x, y: p.y - o.y };
      const t = (w.x * e.y - w.y * e.x) / denom;
      const u = (w.x * dir.y - w.y * dir.x) / denom;
      if (u >= 0 && u <= 1) out.push(t);
    }
  }
  return out;
}

/** The straight piece of a closed ring at distance `at` along it. */
function segmentAt(
  ring: readonly Point[],
  at: number,
): { a: Point; dir: Point; along: number; length: number } | undefined {
  let start = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > 0 && at <= start + length) {
      return {
        a,
        dir: { x: (b.x - a.x) / length, y: (b.y - a.y) / length },
        along: Math.max(0, at - start),
        length,
      };
    }
    start += length;
  }
  return undefined;
}
