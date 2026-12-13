import {
  booleanOpWithPolyTree,
  ClipType,
  EndType,
  FillRule,
  inflatePaths,
  JoinType,
  PolyTree64,
  type Path64,
  type Paths64,
  type PolyPath64,
  trimCollinear,
} from 'clipper2-ts';
import { pointInRing, signedArea } from './measure';
import type { Obstacle } from './obstacles';
import type { Area, Point, Polygon, Ring } from './types';

/** Map pixels are scaled to integers for Clipper2: 1/100 px precision. */
export const CLIPPER_SCALE = 100;

function toPath(ring: Ring): Path64 {
  return ring.map((p) => ({
    x: Math.round(p.x * CLIPPER_SCALE),
    y: Math.round(p.y * CLIPPER_SCALE),
  }));
}

function toPaths(area: Area): Paths64 {
  return area.flatMap((p) => [toPath(p.outer), ...p.holes.map(toPath)]);
}

/** Converts back to map pixels, dropping points on straight edges (they would be wall kinks). */
function fromPath(path: Path64): Point[] {
  return insertTouchingVertices(trimCollinear(path, false)).map((p) => ({
    x: p.x / CLIPPER_SCALE,
    y: p.y / CLIPPER_SCALE,
  }));
}

/**
 * Where a vertex of the ring lies on another edge of the same ring (a T-touch, which Clipper2 may
 * output), inserts that vertex into the edge. Afterwards the touch is a repeated vertex, which
 * `splitPinchedRing` turns into separate simple rings. Exact on Clipper's integer coordinates.
 */
export function insertTouchingVertices(path: Path64): Path64 {
  let ring = [...path];
  for (let guard = 0; guard < 64; guard++) {
    const n = ring.length;
    let inserted = false;
    for (let e = 0; e < n && !inserted; e++) {
      const a = ring[e];
      const b = ring[(e + 1) % n];
      if (!a || !b) continue;
      for (let v = 0; v < n; v++) {
        if (v === e || v === (e + 1) % n) continue;
        const p = ring[v];
        if (!p || (p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y)) continue;
        const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        const within =
          p.x >= Math.min(a.x, b.x) &&
          p.x <= Math.max(a.x, b.x) &&
          p.y >= Math.min(a.y, b.y) &&
          p.y <= Math.max(a.y, b.y);
        if (cross === 0 && within) {
          ring = [...ring.slice(0, e + 1), { x: p.x, y: p.y }, ...ring.slice(e + 1)];
          inserted = true;
          break;
        }
      }
    }
    if (!inserted) return ring;
  }
  return ring;
}

/**
 * Splits a ring that touches itself at a repeated vertex (Clipper2 may return such "pinched"
 * rings) into simple rings. Found by property tests: walls along a pinched ring would overlap.
 */
export function splitPinchedRing(ring: readonly Point[]): Point[][] {
  const pieces: Point[][] = [];
  const stack: Point[] = [];
  const seen = new Map<string, number>(); // point → index in stack
  for (const p of ring) {
    const key = `${String(p.x)},${String(p.y)}`;
    const at = seen.get(key);
    if (at !== undefined) {
      // Close the loop from the earlier occurrence to here as its own ring.
      const loop = stack.splice(at + 1);
      for (const q of loop) seen.delete(`${String(q.x)},${String(q.y)}`);
      if (loop.length >= 2) pieces.push([p, ...loop]);
      continue;
    }
    seen.set(key, stack.length);
    stack.push(p);
  }
  if (stack.length >= 3) pieces.push(stack);
  return pieces.filter((r) => r.length >= 3);
}

/**
 * Splits a pinched ring and sorts the pieces by winding: pieces that wind like the ring's largest
 * piece keep its role; pieces that wind the other way are the opposite (a loop of a pinched outer
 * ring is a hole, a loop of a pinched hole is an island). Found by the union property test.
 */
function splitByWinding(path: Path64): { same: Ring[]; opposite: Ring[] } {
  const pieces = splitPinchedRing(fromPath(path));
  let main = 0;
  for (const piece of pieces)
    if (Math.abs(signedArea(piece)) > Math.abs(main)) main = signedArea(piece);
  const same: Ring[] = [];
  const opposite: Ring[] = [];
  for (const piece of pieces)
    (Math.sign(signedArea(piece)) === Math.sign(main) ? same : opposite).push(piece);
  return { same, opposite };
}

/** Turns Clipper's polygon tree into polygons with holes (islands inside holes become polygons). */
function fromTree(tree: PolyTree64): Polygon[] {
  const result: Polygon[] = [];
  const visit = (node: PolyPath64): void => {
    for (let i = 0; i < node.count; i++) {
      const outer = node.child(i);
      const holes: Ring[] = [];
      for (let j = 0; j < outer.count; j++) {
        const hole = outer.child(j);
        if (hole.polygon) {
          const split = splitByWinding(hole.polygon);
          holes.push(...split.same);
          for (const island of split.opposite) result.push({ outer: island, holes: [] });
        }
        visit(hole); // islands inside this hole
      }
      if (!outer.polygon) continue;
      const split = splitByWinding(outer.polygon);
      holes.push(...split.opposite);
      const outers = split.same;
      for (const ring of outers) {
        // Each hole belongs to the outer piece that contains it.
        const own =
          outers.length === 1
            ? holes
            : holes.filter((h) => h[0] !== undefined && pointInRing(ring, h[0]));
        result.push({ outer: ring, holes: own });
      }
    }
  };
  visit(tree);
  return result;
}

function run(clipType: ClipType, subject: Area, clip: Area): Area {
  const tree = new PolyTree64();
  booleanOpWithPolyTree(clipType, toPaths(subject), toPaths(clip), tree, FillRule.NonZero);
  return fromTree(tree);
}

/** Union of two areas. Overlapping or edge-sharing parts become one polygon without seams. */
export function unionAreas(a: Area, b: Area): Area {
  return run(ClipType.Union, a, b);
}

/** `a` minus `b`. */
export function subtractArea(a: Area, b: Area): Area {
  return run(ClipType.Difference, a, b);
}

export function intersectAreas(a: Area, b: Area): Area {
  return run(ClipType.Intersection, a, b);
}

/**
 * Union of many areas in one pass (as Clipper's own output: outers and holes wound opposite).
 * One sweep over all edges instead of one union per area, which grows with the result each time.
 */
export function unionAll(areas: readonly Area[]): Area {
  return run(ClipType.Union, areas.flat(), []);
}

/** Normalises an area drawn by a user (any orientation, possibly self-overlapping) into polygons. */
export function normalizeArea(area: Area): Area {
  return run(ClipType.Union, area, []);
}

/**
 * True if the two areas overlap or share an edge, i.e. merging them yields fewer separate
 * polygons than they have together.
 */
export function areasConnect(a: Area, b: Area): boolean {
  const na = normalizeArea(a);
  const nb = normalizeArea(b);
  if (na.length === 0 || nb.length === 0) return false;
  return unionAreas(na, nb).length < na.length + nb.length;
}

/**
 * The area grown (delta > 0) or shrunk (delta < 0) by `delta` map pixels, with round corners.
 * Holes shrink when the area grows and vice versa. Parts that vanish are dropped.
 */
export function offsetArea(area: Area, delta: number): Area {
  const paths = inflatePaths(
    toPaths(normalizeArea(area)),
    delta * CLIPPER_SCALE,
    JoinType.Round,
    EndType.Polygon,
    2,
    0.25 * CLIPPER_SCALE,
  );
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Union, paths, [], tree, FillRule.NonZero);
  return fromTree(tree);
}

/** Clipper's miter limit for bands and closed gaps: sharper corners are cut off. */
const MITER = 2;

/**
 * The area an obstacle covers: its inside and its lines as bands of twice its radius.
 * Open lines end straight at their end points ("flat") or one radius beyond them ("square").
 */
export function obstacleArea(obstacle: Obstacle, ends: 'flat' | 'square' = 'flat'): Area {
  const end = ends === 'flat' ? EndType.Butt : EndType.Square;
  const bands = obstacle.lines.flatMap(({ points, closed }) =>
    obstacle.radius > 0 && points.length > 1
      ? inflatePaths(
          [toPath(points)],
          obstacle.radius * CLIPPER_SCALE,
          JoinType.Miter,
          closed ? EndType.Joined : end,
          MITER,
        )
      : [],
  );
  const tree = new PolyTree64();
  const inside = toPaths(normalizeArea(obstacle.area ?? []));
  booleanOpWithPolyTree(ClipType.Union, [...bands, ...inside], [], tree, FillRule.NonZero);
  return fromTree(tree);
}

/**
 * The area with gaps up to `gap` map pixels wide filled, between its parts and in its holes. Its
 * outside stays as it is.
 */
export function closeGaps(area: Area, gap: number): Area {
  const half = (gap / 2) * CLIPPER_SCALE;
  const grown = inflatePaths(
    toPaths(normalizeArea(area)),
    half,
    JoinType.Miter,
    EndType.Polygon,
    MITER,
  );
  const closed = inflatePaths(grown, -half, JoinType.Miter, EndType.Polygon, MITER);
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Union, [...closed, ...toPaths(area)], [], tree, FillRule.NonZero);
  return fromTree(tree);
}

/**
 * A ring grown by `delta` map pixels with mitred (sharp) corners, as a roof's eaves reach past
 * its walls (ADR-0024). Very sharp corners are cut off at four times `delta`. Returns the largest
 * outer ring of the result; `delta` 0 returns the ring as it is.
 */
export function growRing(ring: Ring, delta: number): Ring {
  if (delta === 0) return ring;
  const paths = inflatePaths(
    toPaths(normalizeArea([{ outer: ring, holes: [] }])),
    delta * CLIPPER_SCALE,
    JoinType.Miter,
    EndType.Polygon,
    4,
  );
  const tree = new PolyTree64();
  booleanOpWithPolyTree(ClipType.Union, paths, [], tree, FillRule.NonZero);
  let best: Ring = ring;
  let bestArea = -1;
  for (const polygon of fromTree(tree)) {
    const a = Math.abs(signedArea(polygon.outer));
    if (a > bestArea) {
      bestArea = a;
      best = polygon.outer;
    }
  }
  return best;
}
