import { item } from './item';
import type { Point } from './types';

export type WallJoin = 'bevel' | 'mitre' | 'frame';

export interface WallBandOptions {
  /** Band thickness in map pixels (the wall texture's height, scaled to the map). */
  readonly thickness: number;
  /**
   * Outer corner style: bevel like DungeonDraft (default, Q-022), mitre, or frame: the mitred shape
   * with the texture of both sides running on to the diagonal (straight paths, phase 17).
   */
  readonly join?: WallJoin;
  /** Mitre corners whose point would be farther than `mitreLimit × thickness / 2` become bevels. */
  readonly mitreLimit?: number;
}

/** An open wall end, for drawing the end cap texture. */
export interface WallCap {
  /** The wall's end point. */
  readonly at: Point;
  /** Unit vector pointing away from the wall, along its last segment. */
  readonly outward: Point;
}

/**
 * Triangles of a wall band. `positions` and `uvs` hold x,y pairs per vertex; `u` is the distance
 * along the wall line in map pixels (texture repeats 1:1, docs/behavior/dungeondraft-walls.md),
 * `v` is 0 on the left side of the walking direction and 1 on the right.
 */
export interface WallBand {
  readonly positions: number[];
  readonly uvs: number[];
  readonly indices: number[];
  readonly caps: readonly WallCap[];
  /** Total length of the wall line. */
  readonly length: number;
}

const EPS = 1e-9;

/** Removes consecutive duplicate points (and the closing duplicate of a closed line). */
export function cleanPolyline(points: readonly Point[], closed: boolean): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > EPS) out.push(p);
  }
  if (closed && out.length > 1) {
    const first = item(out, 0);
    const last = item(out, out.length - 1);
    if (Math.hypot(first.x - last.x, first.y - last.y) <= EPS) out.pop();
  }
  return out;
}

/**
 * Builds the triangles of a wall of the given thickness along a polyline. Inner corners are joined
 * at the intersection of the offset lines (clamped for very acute angles), outer corners are
 * bevelled or mitred; open walls have square ends.
 */
export function wallBand(
  points: readonly Point[],
  closed: boolean,
  options: WallBandOptions,
): WallBand {
  const pts = cleanPolyline(points, closed);
  const half = options.thickness / 2;
  const join = options.join ?? 'bevel';
  const mitreLimit = options.mitreLimit ?? 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const empty: WallBand = { positions, uvs, indices, caps: [], length: 0 };
  if (pts.length < 2 || half <= 0) return empty;

  const n = pts.length;
  const segCount = closed ? n : n - 1;
  const seg = (i: number) => {
    const a = item(pts, i % n);
    const b = item(pts, (i + 1) % n);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    return { a, b, len, d, normal: { x: d.y, y: -d.x } }; // left normal in screen coordinates (y down)
  };
  const segments = Array.from({ length: segCount }, (_, i) => seg(i));

  // Distance along the line at each segment start.
  const at: number[] = [];
  let total = 0;
  for (const s of segments) {
    at.push(total);
    total += s.len;
  }

  const vertex = (p: Point, u: number, v: number): number => {
    positions.push(p.x, p.y);
    uvs.push(u, v);
    return positions.length / 2 - 1;
  };
  const offset = (p: Point, normal: Point, side: 1 | -1): Point => ({
    x: p.x + side * half * normal.x,
    y: p.y + side * half * normal.y,
  });

  // For each segment, the left (v=0) and right (v=1) points at its start and end after joins.
  const starts: { left: Point; right: Point }[] = segments.map((s) => ({
    left: offset(s.a, s.normal, 1),
    right: offset(s.a, s.normal, -1),
  }));
  const ends: { left: Point; right: Point }[] = segments.map((s) => ({
    left: offset(s.b, s.normal, 1),
    right: offset(s.b, s.normal, -1),
  }));

  const joinCount = closed ? segCount : segCount - 1;
  for (let j = 0; j < joinCount; j++) {
    const prev = item(segments, j);
    const next = item(segments, (j + 1) % segCount);
    const corner = prev.b;
    const cross = prev.d.x * next.d.y - prev.d.y * next.d.x; // > 0: turns right on screen (y down)
    if (Math.abs(cross) < 1e-9) continue; // straight on: nothing to join
    const innerSide: 1 | -1 = cross > 0 ? -1 : 1; // the side the line turns towards
    const outerSide: 1 | -1 = innerSide === 1 ? -1 : 1;
    const key = (side: 1 | -1): 'left' | 'right' => (side === 1 ? 'left' : 'right');

    // Inner corner: intersection of the two offset lines, if it stays within both segments.
    const bisector = { x: prev.normal.x + next.normal.x, y: prev.normal.y + next.normal.y };
    const bl = Math.hypot(bisector.x, bisector.y);
    const cosHalf = bl / 2; // cos of half the angle between the normals
    if (bl > EPS) {
      const mitreLen = half / cosHalf;
      const along = Math.sqrt(Math.max(0, mitreLen * mitreLen - half * half));
      const inner = {
        x: corner.x + innerSide * (bisector.x / bl) * mitreLen,
        y: corner.y + innerSide * (bisector.y / bl) * mitreLen,
      };
      const mitred = along < Math.min(prev.len, next.len);
      if (mitred) {
        ends[j] = { ...item(ends, j), [key(innerSide)]: inner };
        starts[(j + 1) % segCount] = {
          ...item(starts, (j + 1) % segCount),
          [key(innerSide)]: inner,
        };
      }
      // Outer corner. Its apex is where the two segment quads meet on the inner side: the inner
      // mitre point if the segments end there, else the corner itself (then the quads still reach
      // the inner offset points, and the apex at the corner closes the gap between them).
      if (join === 'frame' && mitred && mitreLen <= mitreLimit * half) {
        // Both segments run on to the diagonal, like a picture frame: no wedge, no stretched texture.
        const tip = {
          x: corner.x + outerSide * (bisector.x / bl) * mitreLen,
          y: corner.y + outerSide * (bisector.y / bl) * mitreLen,
        };
        const nextIndex = (j + 1) % segCount;
        ends[j] = { ...item(ends, j), [key(outerSide)]: tip };
        starts[nextIndex] = { ...item(starts, nextIndex), [key(outerSide)]: tip };
        continue;
      }
      const outerA = item(ends, j)[key(outerSide)];
      const outerB = item(starts, (j + 1) % segCount)[key(outerSide)];
      const u = at[(j + 1) % segCount] === 0 ? total : item(at, (j + 1) % segCount);
      const v = outerSide === 1 ? 0 : 1;
      const c = mitred ? vertex(inner, u, innerSide === 1 ? 0 : 1) : vertex(corner, u, 0.5);
      if (join !== 'bevel' && mitreLen <= mitreLimit * half) {
        const tip = {
          x: corner.x + outerSide * (bisector.x / bl) * mitreLen,
          y: corner.y + outerSide * (bisector.y / bl) * mitreLen,
        };
        const t = vertex(tip, u, v);
        indices.push(c, vertex(outerA, u, v), t, c, t, vertex(outerB, u, v));
      } else {
        indices.push(c, vertex(outerA, u, v), vertex(outerB, u, v));
      }
    }
  }

  // Segment quads. Each corner's u is its projection onto the wall line, so the texture stays
  // perpendicular to the wall even where inner corners moved a point along it.
  segments.forEach((s, i) => {
    const u0 = item(at, i);
    const st = item(starts, i);
    const en = item(ends, i);
    const along = (p: Point) => u0 + (p.x - s.a.x) * s.d.x + (p.y - s.a.y) * s.d.y;
    const a = vertex(st.left, along(st.left), 0);
    const b = vertex(st.right, along(st.right), 1);
    const c = vertex(en.right, along(en.right), 1);
    const d = vertex(en.left, along(en.left), 0);
    indices.push(a, b, c, a, c, d);
  });

  const caps: WallCap[] = [];
  if (!closed) {
    const first = item(segments, 0);
    const last = item(segments, segCount - 1);
    caps.push(
      { at: first.a, outward: { x: -first.d.x, y: -first.d.y } },
      { at: last.b, outward: last.d },
    );
  }
  return { positions, uvs, indices, caps, length: total };
}
