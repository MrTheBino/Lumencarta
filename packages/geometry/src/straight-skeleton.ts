import { signedArea } from './measure';
import type { Point, Ring } from './types';

/**
 * The straight skeleton of a simple polygon (ADR-0024): every edge's line moves inwards at unit
 * speed; the corners trace the skeleton's arcs; each edge sweeps one face. A roof of equal pitch
 * over the polygon has one slope per face, rising with the distance to that face's edge.
 *
 * Event driven, as in Felkel and Obdržálek: edge events (two neighbouring corners meet) and split
 * events (a reflex corner reaches the opposite wavefront). After each event all next events are
 * computed again from the current wavefront – O(n³) in the worst case, which is fast for the
 * outlines of buildings (a few hundred corners) and keeps no stale events. Opposite parallel
 * wavefronts that meet (a rectangle's ridge) close along their overlap at once.
 */

/** A skeleton node: where an arc starts or ends; `t` is its distance to its faces' edges. */
export interface SkeletonNode {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

/** An arc between two nodes, on the border of the faces of edges `left` and `right`. */
export interface SkeletonArc {
  readonly a: number;
  readonly b: number;
  readonly left: number;
  readonly right: number;
}

export interface StraightSkeleton {
  /** The polygon, oriented with positive signed area (interior to the left of each edge). */
  readonly ring: Ring;
  /** Nodes 0 … n−1 are the polygon's corners (t = 0). */
  readonly nodes: readonly SkeletonNode[];
  readonly arcs: readonly SkeletonArc[];
  /** One face per edge i (from corner i to corner i + 1): its nodes in order, starting at i. */
  readonly faces: readonly (readonly number[])[];
}

interface Vertex {
  /** The node where this vertex started moving. */
  node: number;
  /** Its position at time t0. */
  p: Point;
  t0: number;
  /** The wavefront edges to its left (incoming) and right (outgoing). */
  eL: number;
  eR: number;
  /** Velocity: n_L · w = n_R · w = 1; null when the edges are opposite and parallel. */
  w: Point | null;
  prev: Vertex;
  next: Vertex;
  alive: boolean;
  /** Reflex corner: the wavefront turns right here. */
  reflex: boolean;
}

type Event =
  | { kind: 'edge'; t: number; a: Vertex; b: Vertex; at: Point }
  | { kind: 'split'; t: number; v: Vertex; x: Vertex; y: Vertex; edge: number; at: Point };

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

export class SkeletonError extends Error {}

/** The straight skeleton of a simple polygon without holes (at least three corners). */
export function straightSkeleton(input: Ring): StraightSkeleton {
  const ring = dedupe(signedArea(input) < 0 ? [...input].reverse() : [...input]);
  const n = ring.length;
  if (n < 3) throw new SkeletonError('A roof needs an outline with at least three corners.');
  let size = 0;
  for (const p of ring) size = Math.max(size, Math.abs(p.x), Math.abs(p.y));
  const eps = Math.max(1, size) * 1e-9;
  const near = Math.max(1, size) * 1e-6;

  const dirs: Point[] = [];
  const normals: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = at(ring, i);
    const b = at(ring, i + 1);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    dirs.push(d);
    normals.push({ x: -d.y, y: d.x }); // interior to the left
  }
  const nodes: SkeletonNode[] = ring.map((p) => ({ x: p.x, y: p.y, t: 0 }));
  const arcs: SkeletonArc[] = [];
  const addNode = (p: Point, t: number) => nodes.push({ x: p.x, y: p.y, t }) - 1;
  /** Ends a vertex's path at a node: the arc between its two faces. */
  const finish = (v: Vertex, node: number) => {
    if (v.node !== node) arcs.push({ a: v.node, b: node, left: v.eL, right: v.eR });
  };
  const posAt = (v: Vertex, t: number): Point =>
    v.w ? { x: v.p.x + (t - v.t0) * v.w.x, y: v.p.y + (t - v.t0) * v.w.y } : v.p;
  const velocity = (eL: number, eR: number): Point | null => {
    const nl = item(normals, eL);
    const nr = item(normals, eR);
    const det = cross(nl, nr);
    if (Math.abs(det) < 1e-12) return dot(nl, nr) > 0 ? nl : null;
    // Solve [nl; nr] w = [1; 1].
    return { x: (nr.y - nl.y) / det, y: (nl.x - nr.x) / det };
  };
  const make = (node: number, p: Point, t0: number, eL: number, eR: number): Vertex => {
    const v = { node, p, t0, eL, eR, w: velocity(eL, eR), alive: true } as Vertex;
    v.reflex = cross(item(dirs, eL), item(dirs, eR)) < -1e-12;
    return v;
  };

  // The first wavefront: one vertex per corner, between edge i−1 and edge i.
  const first = ring.map((p, i) => make(i, p, 0, (i + n - 1) % n, i));
  first.forEach((v, i) => {
    v.prev = item(first, (i + n - 1) % n);
    v.next = item(first, (i + 1) % n);
  });
  let lavs: Vertex[] = [item(first, 0)];
  let now = 0;

  const members = (start: Vertex): Vertex[] => {
    const out: Vertex[] = [];
    let v = start;
    do {
      out.push(v);
      v = v.next;
      if (out.length > 4 * n + 8)
        throw new SkeletonError('The roof outline could not be resolved.');
    } while (v !== start);
    return out;
  };
  const link = (a: Vertex, b: Vertex) => {
    a.next = b;
    b.prev = a;
  };

  /** Opposite parallel wavefronts meeting at a vertex close along their overlap at once. */
  const closeRidges = (lav: Vertex): Vertex | null => {
    for (let guard = 0; guard < 4 * n + 8; guard++) {
      const vs = members(lav);
      if (vs.length <= 2) return lav;
      const v = vs.find((x) => x.w === null);
      if (!v) return lav;
      const p = v.p;
      const d = item(dirs, v.eR); // the right edge runs away from v along the ridge
      const sPrev = dot(sub(posAt(v.prev, now), p), d);
      const sNext = dot(sub(posAt(v.next, now), p), d);
      const prev = v.prev;
      const next = v.next;
      v.alive = false;
      if (Math.abs(sPrev - sNext) <= near) {
        // Both neighbours end the ridge at one point.
        const q = posAt(next, now);
        const node = addNode(q, now);
        arcs.push({ a: v.node, b: node, left: v.eL, right: v.eR });
        finish(prev, node);
        finish(next, node);
        prev.alive = false;
        next.alive = false;
        if (prev.prev === next) return null; // the three were the whole wavefront
        const merged = make(node, q, now, prev.eL, next.eR);
        link(prev.prev, merged);
        link(merged, next.next);
        lav = merged;
      } else if (sPrev < sNext) {
        // The ridge ends where the previous vertex is; the right edge goes on from there.
        const q = posAt(prev, now);
        const node = addNode(q, now);
        if (v.node !== node) arcs.push({ a: v.node, b: node, left: v.eL, right: v.eR });
        finish(prev, node);
        prev.alive = false;
        const moved = make(node, q, now, prev.eL, v.eR);
        link(prev.prev, moved);
        link(moved, next);
        lav = moved;
      } else {
        const q = posAt(next, now);
        const node = addNode(q, now);
        if (v.node !== node) arcs.push({ a: v.node, b: node, left: v.eL, right: v.eR });
        finish(next, node);
        next.alive = false;
        const moved = make(node, q, now, v.eL, next.eR);
        link(prev, moved);
        link(moved, next.next);
        lav = moved;
      }
    }
    throw new SkeletonError('The roof outline could not be resolved.');
  };

  /** A wavefront of two or one vertices left: they meet; the region is closed. */
  const closeSmall = (lav: Vertex) => {
    const vs = members(lav);
    if (vs.length === 1) {
      const v = item(vs, 0);
      finish(v, addNode(posAt(v, now), now));
    } else if (vs.length === 2) {
      const [a, b] = vs as [Vertex, Vertex];
      const pa = posAt(a, now);
      const pb = posAt(b, now);
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) <= near) {
        const node = addNode(pa, now);
        finish(a, node);
        finish(b, node);
      } else {
        const na = addNode(pa, now);
        const nb = addNode(pb, now);
        finish(a, na);
        finish(b, nb);
        arcs.push({ a: na, b: nb, left: a.eR, right: a.eL });
      }
    }
    for (const v of vs) v.alive = false;
  };

  const nextEvent = (): Event | null => {
    let best: Event | null = null;
    const consider = (e: Event) => {
      if (e.t < now - eps) return;
      if (
        !best ||
        e.t < best.t - eps ||
        (Math.abs(e.t - best.t) <= eps && e.kind === 'edge' && best.kind === 'split')
      )
        best = e;
    };
    for (const lav of lavs) {
      const vs = members(lav);
      for (const a of vs) {
        const b = a.next;
        // Edge event: a and b meet on their common edge.
        if (a.w && b.w && a.eR === b.eL) {
          const d = item(dirs, a.eR);
          const gap = dot(sub(posAt(b, now), posAt(a, now)), d);
          const closing = dot(sub(b.w, a.w), d);
          if (closing < -1e-12) {
            const t = now - gap / closing;
            consider({ kind: 'edge', t, a, b, at: posAt(a, Math.max(t, now)) });
          }
        }
        // Split event: a reflex vertex reaches a wavefront edge that is not its own.
        if (a.reflex && a.w) {
          for (const x of vs) {
            const y = x.next;
            const e = x.eR;
            if (y.eL !== e || x === a || y === a || e === a.eL || e === a.eR) continue;
            const ne = item(normals, e);
            const approach = 1 - dot(ne, a.w);
            if (approach <= 1e-12) continue;
            const anchor = at(ring, e);
            const base = { x: a.p.x - a.t0 * a.w.x, y: a.p.y - a.t0 * a.w.y };
            const t = dot(ne, sub(base, anchor)) / approach;
            if (t < now - eps) continue;
            const hit = posAt(a, t);
            const d = item(dirs, e);
            const px = posAt(x, t);
            const py = posAt(y, t);
            const s = dot(sub(hit, px), d);
            const len = dot(sub(py, px), d);
            if (s < -near || s > len + near) continue;
            consider({ kind: 'split', t, v: a, x, y, edge: e, at: hit });
          }
        }
      }
    }
    return best;
  };

  for (let guard = 0; guard < 20 * n + 50; guard++) {
    // Resolve ridges and small wavefronts at the current time.
    const next: Vertex[] = [];
    for (const lav of lavs) {
      if (!lav.alive) continue;
      const resolved = closeRidges(lav);
      if (!resolved) continue;
      if (members(resolved).length <= 2) closeSmall(resolved);
      else next.push(resolved);
    }
    lavs = next;
    if (lavs.length === 0) break;
    const event = nextEvent();
    if (!event) throw new SkeletonError('The roof outline could not be resolved.');
    now = Math.max(now, event.t);
    if (event.kind === 'edge') {
      const { a, b } = event;
      const node = addNode(event.at, now);
      finish(a, node);
      finish(b, node);
      a.alive = false;
      b.alive = false;
      const merged = make(node, event.at, now, a.eL, b.eR);
      const lavIndex = lavs.findIndex((l) => members(l).includes(a));
      link(a.prev, merged);
      link(merged, b.next);
      lavs[lavIndex] = merged;
    } else {
      const { v, x, y, edge } = event;
      const node = addNode(event.at, now);
      finish(v, node);
      v.alive = false;
      const lavIndex = lavs.findIndex((l) => members(l).includes(v));
      // Left part: … v.prev → v1 → y …; right part: … x → v2 → v.next …
      const v1 = make(node, event.at, now, v.eL, edge);
      const v2 = make(node, event.at, now, edge, v.eR);
      const vPrev = v.prev;
      const vNext = v.next;
      link(vPrev, v1);
      link(v1, y);
      link(x, v2);
      link(v2, vNext);
      lavs.splice(lavIndex, 1, v1, v2);
    }
  }
  if (lavs.length > 0) throw new SkeletonError('The roof outline could not be resolved.');
  return { ring, nodes, arcs, faces: buildFaces(n, nodes, arcs) };
}

/** Face i: corner i → corner i + 1, then along its arcs back to corner i. */
function buildFaces(
  n: number,
  nodes: readonly SkeletonNode[],
  arcs: readonly SkeletonArc[],
): number[][] {
  const faces: number[][] = [];
  for (let i = 0; i < n; i++) {
    const adj = new Map<number, number[]>();
    const add = (a: number, b: number) => {
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
    };
    for (const arc of arcs) if (arc.left === i || arc.right === i) add(arc.a, arc.b);
    const start = (i + 1) % n;
    const path = [i, start];
    const used = new Set<string>([`${String(i)}-${String(start)}`]);
    let current = start;
    let prev = i;
    for (let guard = 0; guard < arcs.length + 2 && current !== i; guard++) {
      const options = (adj.get(current) ?? []).filter(
        (m) => !used.has(`${String(current)}-${String(m)}`) && m !== prev,
      );
      const nextNode =
        options.find((m) => m === i) ??
        options.sort((a, b) => item(nodes, b).t - item(nodes, a).t)[0];
      if (nextNode === undefined) break;
      used.add(`${String(current)}-${String(nextNode)}`);
      used.add(`${String(nextNode)}-${String(current)}`);
      if (nextNode !== i) path.push(nextNode);
      prev = current;
      current = nextNode;
    }
    faces.push(path);
  }
  return faces;
}

function dedupe(ring: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of ring) {
    const last = out[out.length - 1];
    if (last?.x !== p.x || last.y !== p.y) out.push(p);
  }
  while (
    out.length > 1 &&
    out[0]?.x === out[out.length - 1]?.x &&
    out[0]?.y === out[out.length - 1]?.y
  )
    out.pop();
  // Drop corners on a straight line: they add no face of their own.
  const kept: Point[] = [];
  for (let i = 0; i < out.length; i++) {
    const a = at(out, i - 1);
    const b = at(out, i);
    const c = at(out, i + 1);
    if (
      Math.abs(cross(sub(b, a), sub(c, b))) > 1e-9 * (1 + Math.abs(b.x) + Math.abs(b.y)) ||
      dot(sub(b, a), sub(c, b)) < 0
    )
      kept.push(b);
  }
  return kept;
}

function at(ring: readonly Point[], i: number): Point {
  const p = ring[((i % ring.length) + ring.length) % ring.length];
  if (!p) throw new SkeletonError('Empty outline.');
  return p;
}

function item<T>(list: readonly T[], i: number): T {
  const v = list[i];
  if (v === undefined) throw new SkeletonError('Index out of range.');
  return v;
}
