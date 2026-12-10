/**
 * Drawing walls that join others (UI-7): wall points snap onto other walls, and a new wall that
 * starts or ends at a free wall's end continues that wall.
 */
import {
  isRoomElement,
  isWallElement,
  type Invocation,
  type MapState,
  type TextureRef,
} from '@lumencarta/core';
import { nearestOnPolyline, ringsOf, type Point } from '@lumencarta/geometry';

const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

function layerOf(map: MapState, layerId: string) {
  return map.floors.flatMap((f) => f.layers).find((l) => l.id === layerId);
}

/**
 * The point `p` snapped onto a wall of the layer, if one is within `tolerance` (map pixels): an
 * open free wall's end first, else the nearest point on any wall line (rooms and free walls).
 */
export function snapToWalls(
  map: MapState,
  layerId: string,
  p: Point,
  tolerance: number,
): Point | null {
  const layer = layerOf(map, layerId);
  if (!layer) return null;
  let best: { point: Point; distance: number } | null = null;
  for (const e of layer.elements) {
    if (!isWallElement(e) || e.closed) continue;
    for (const end of [e.points[0], e.points.at(-1)]) {
      if (!end) continue;
      const d = Math.hypot(end.x - p.x, end.y - p.y);
      if (d <= tolerance && (!best || d < best.distance)) best = { point: end, distance: d };
    }
  }
  if (best) return best.point;
  for (const e of layer.elements) {
    const lines = isRoomElement(e)
      ? ringsOf(e.polygons).map((points) => ({ points, closed: true }))
      : isWallElement(e)
        ? [{ points: e.points, closed: e.closed }]
        : [];
    for (const line of lines) {
      if (line.points.length < 2) continue;
      const near = nearestOnPolyline(line.points, line.closed, p);
      if (near.offset <= tolerance && (!best || near.offset < best.distance))
        best = { point: near.point, distance: near.offset };
    }
  }
  return best?.point ?? null;
}

const textureKey = (ref: TextureRef) =>
  'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;

/**
 * A new open wall (`wall.draw`) that starts or ends exactly at the end of an open free wall with the
 * same texture becomes a `wall.extend` of that wall: one wall with real corners. Otherwise the
 * invocation is returned as it is.
 */
export function continueWall(map: MapState, invocation: Invocation): Invocation {
  if (invocation.type !== 'wall.draw') return invocation;
  const p = invocation.params as {
    layerId: string;
    points: Point[];
    closed: boolean;
    wall: TextureRef;
  };
  const first = p.points[0];
  const last = p.points.at(-1);
  const layer = layerOf(map, p.layerId);
  if (p.closed || !first || !last || !layer) return invocation;
  for (const e of layer.elements) {
    if (!isWallElement(e) || e.closed || textureKey(e.wall) !== textureKey(p.wall)) continue;
    const start = e.points[0];
    const end = e.points.at(-1);
    if (!start || !end) continue;
    // The new points after the joined end, in the direction away from the wall.
    const fromStart = same(first, start) || same(last, start);
    const fromEnd = same(first, end) || same(last, end);
    if (!fromStart && !fromEnd) continue;
    const drawn = same(first, start) || same(first, end) ? p.points : [...p.points].reverse();
    return {
      type: 'wall.extend',
      params: { id: e.id, at: fromEnd ? 'end' : 'start', points: drawn.slice(1), unit: 'px' },
    };
  }
  return invocation;
}
