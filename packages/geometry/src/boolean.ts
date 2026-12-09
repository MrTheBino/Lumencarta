import {
  booleanOpWithPolyTree,
  ClipType,
  FillRule,
  PolyTree64,
  type Path64,
  type Paths64,
  type PolyPath64,
  trimCollinear,
} from 'clipper2-ts';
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
  return trimCollinear(path, false).map((p) => ({
    x: p.x / CLIPPER_SCALE,
    y: p.y / CLIPPER_SCALE,
  }));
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
          const ring = fromPath(hole.polygon);
          if (ring.length >= 3) holes.push(ring);
        }
        visit(hole); // islands inside this hole
      }
      if (outer.polygon) {
        const ring = fromPath(outer.polygon);
        if (ring.length >= 3) result.push({ outer: ring, holes });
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
