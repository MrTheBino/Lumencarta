import { signedArea } from './measure';
import { straightSkeleton } from './straight-skeleton';
import type { Point, Ring } from './types';
import type { Segment } from './visibility';

/**
 * Roof geometry (ADR-0024): the faces of a hip or gable roof over an outline, and the lines where
 * they meet. Heights are in map pixels of horizontal distance from the face's eave; a roof of
 * pitch θ rises tan θ times that.
 */
export type RoofForm = 'hip' | 'gable';

export interface RoofFace {
  /** The eave: the outline edge this face slopes up from (the face lies to its left). */
  readonly eave: Segment;
  /** The face's outline, starting with the eave's two ends. */
  readonly ring: Ring;
  /** Height of each ring point (its distance from the eave's line). */
  readonly heights: readonly number[];
}

/** A line between two faces, with the height at each end. */
export interface RoofLine {
  readonly a: Point;
  readonly b: Point;
  readonly ha: number;
  readonly hb: number;
}

export interface RoofGeometry {
  readonly faces: readonly RoofFace[];
  /** Horizontal lines at the top, where two faces slope away from each other. */
  readonly ridges: readonly RoofLine[];
  /** Sloping lines over outer corners. */
  readonly hips: readonly RoofLine[];
  /** Sloping lines over inner corners, where two faces slope towards each other. */
  readonly valleys: readonly RoofLine[];
  /** The highest point's height. */
  readonly top: number;
}

/** The element at index i (wrapping around); a clear error instead of a silent fallback. */
function at<T>(list: readonly T[], i: number): T {
  const v = list[((i % list.length) + list.length) % list.length];
  if (v === undefined) throw new Error('Roof geometry: empty outline.');
  return v;
}

/** The outline with positive signed area and without repeated or straight-line corners. */
function clean(outline: Ring): Point[] {
  const ring = signedArea(outline) < 0 ? [...outline].reverse() : [...outline];
  const out: Point[] = [];
  for (const p of ring) {
    const last = out.at(-1);
    if (last === undefined || Math.hypot(last.x - p.x, last.y - p.y) > 1e-9) out.push(p);
  }
  while (
    out.length > 1 &&
    Math.hypot(at(out, 0).x - at(out, -1).x, at(out, 0).y - at(out, -1).y) <= 1e-9
  )
    out.pop();
  return out.filter((b, i) => {
    const a = at(out, i - 1);
    const c = at(out, i + 1);
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
    return Math.abs(cr) > 1e-9 * scale;
  });
}

/** Whether an outline is a rectangle (four corners at right angles), the shape gable roofs need. */
export function isRectangle(outline: Ring): boolean {
  const r = clean(outline);
  if (r.length !== 4) return false;
  return r.every((b, i) => {
    const a = at(r, i - 1);
    const c = at(r, i + 1);
    const u = { x: b.x - a.x, y: b.y - a.y };
    const v = { x: c.x - b.x, y: c.y - b.y };
    return Math.abs(u.x * v.x + u.y * v.y) <= 1e-6 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
  });
}

/** The faces and lines of a roof over a simple outline. Gable roofs need a rectangle. */
export function roofGeometry(outline: Ring, form: RoofForm = 'hip'): RoofGeometry {
  if (form === 'gable') {
    if (!isRectangle(outline)) throw new Error('A gable roof needs a rectangular outline.');
    return gable(clean(outline));
  }
  const sk = straightSkeleton(outline);
  const node = (k: number) => at(sk.nodes, k);
  const faces: RoofFace[] = sk.faces.map((face, i) => ({
    eave: { a: at(sk.ring, i), b: at(sk.ring, i + 1) },
    ring: face.map((k) => ({ x: node(k).x, y: node(k).y })),
    heights: face.map((k) => node(k).t),
  }));
  const plane = (i: number, q: Point) => distanceToEave(at(faces, i), q);

  let size = 1;
  for (const p of sk.ring) size = Math.max(size, Math.abs(p.x), Math.abs(p.y));
  const ridges: RoofLine[] = [];
  const hips: RoofLine[] = [];
  const valleys: RoofLine[] = [];
  const seen = new Set<string>();
  for (const arc of sk.arcs) {
    const a = node(arc.a);
    const b = node(arc.b);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length <= size * 1e-9 || arc.left === arc.right) continue;
    const key = [arc.a, arc.b].sort((x, y) => x - y).join('-');
    if (seen.has(key)) continue;
    seen.add(key);
    // Coplanar faces (collinear eaves) meet without a line.
    const eb = at(faces, arc.right).eave;
    if (
      Math.abs(plane(arc.left, eb.a)) < size * 1e-6 &&
      Math.abs(plane(arc.left, eb.b)) < size * 1e-6
    )
      continue;
    // In the right face's region next to the arc, its own plane is lower when the edge is convex.
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const step = Math.max(length, 1) * 1e-3;
    const sides = [
      { x: mid.x - ((b.y - a.y) / length) * step, y: mid.y + ((b.x - a.x) / length) * step },
      { x: mid.x + ((b.y - a.y) / length) * step, y: mid.y - ((b.x - a.x) / length) * step },
    ];
    const convex = sides.some((q) => insideFace(faces, arc.left, arc.right, q));
    const line = { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ha: a.t, hb: b.t };
    if (!convex) valleys.push(line);
    else if (Math.abs(a.t - b.t) <= Math.max(1e-9 * size, length * 1e-6)) ridges.push(line);
    else hips.push(line);
  }
  return { faces, ridges, hips, valleys, top: Math.max(0, ...sk.nodes.map((q) => q.t)) };
}

/** Whether q lies in one of the two faces and that face's own plane is the lower there. */
function insideFace(faces: readonly RoofFace[], i: number, j: number, q: Point): boolean {
  for (const k of [i, j]) {
    const face = at(faces, k);
    if (!pointInRingLocal(face.ring, q)) continue;
    return distanceToEave(face, q) < distanceToEave(at(faces, k === i ? j : i), q);
  }
  return false;
}

function distanceToEave(face: RoofFace, q: Point): number {
  const { a, b } = face.eave;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return ((q.x - a.x) * -(b.y - a.y) + (q.y - a.y) * (b.x - a.x)) / len;
}

function pointInRingLocal(ring: Ring, q: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = at(ring, i);
    const b = at(ring, j);
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

/** A gable roof over a rectangle: two faces sloping up from the long sides to a ridge. */
function gable(r: Point[]): RoofGeometry {
  const [p0, p1, p2, p3] = r as [Point, Point, Point, Point];
  const len01 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const len12 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  // The eaves are the long sides: p0→p1 and p2→p3, or p1→p2 and p3→p0.
  const [a, b, c, d] = len01 >= len12 ? [p0, p1, p2, p3] : [p1, p2, p3, p0];
  const half = (len01 >= len12 ? len12 : len01) / 2;
  const m1 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
  const m2 = { x: (d.x + a.x) / 2, y: (d.y + a.y) / 2 };
  return {
    faces: [
      { eave: { a, b }, ring: [a, b, m1, m2], heights: [0, 0, half, half] },
      { eave: { a: c, b: d }, ring: [c, d, m2, m1], heights: [0, 0, half, half] },
    ],
    ridges: [{ a: m2, b: m1, ha: half, hb: half }],
    hips: [],
    valleys: [],
    top: half,
  };
}
