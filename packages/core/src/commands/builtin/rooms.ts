import {
  areaOf,
  areasConnect,
  intersectAreas,
  curveTolerancePx,
  ellipse,
  flattenClosedCurve,
  normalizeArea,
  rectangle,
  subtractArea,
  unionAreas,
  type Area,
  type Point,
  type Polygon,
} from '@lumencarta/geometry';
import { z } from 'zod';
import {
  DEFAULT_FLOOR,
  DEFAULT_WALL,
  isRoomElement,
  isWallElement,
  pointSchema,
  textureRefSchema,
  wallJoinSchema,
  type RoomElement,
  type TextureRef,
} from '../../elements/structure';
import {
  cleanSurfaceColor,
  COLOR_TEXT,
  surfaceColorSchema,
  type SurfaceColor,
} from '../../elements/surface-color';
import { isPortalElement } from '../../elements/portal';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Element, Layer, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';
import { patchLayer } from './patch';
import { reanchorPortals } from './reanchor';
import { seamDoors } from './seam-doors';

const positive = z.number().positive();

/** Room shapes, in the unit given by `unit` (cells by default for convenience, or pixels). */
export const shapeSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('rectangle'),
      x: z.number(),
      y: z.number(),
      width: positive,
      height: positive,
    })
    .strict(),
  z.object({ type: z.literal('polygon'), points: z.array(pointSchema).min(3) }).strict(),
  z
    .object({
      type: z.literal('ellipse'),
      cx: z.number(),
      cy: z.number(),
      rx: positive,
      ry: positive,
    })
    .strict(),
  z
    .object({
      type: z.literal('curve'),
      anchors: z
        .array(z.object({ point: pointSchema, in: pointSchema, out: pointSchema }).strict())
        .min(2),
    })
    .strict(),
]);

export type Shape = z.infer<typeof shapeSchema>;

export const unitSchema = z.enum(['cells', 'px']).default('cells');

/** Builds the area of a shape in map pixels. */
export function shapeArea(shape: Shape, unit: 'cells' | 'px', cellSizePx: number): Area {
  const k = unit === 'cells' ? cellSizePx : 1;
  const tolerance = curveTolerancePx(cellSizePx);
  const scale = (p: { x: number; y: number }) => ({ x: p.x * k, y: p.y * k });
  let polygon: Polygon;
  switch (shape.type) {
    case 'rectangle':
      polygon = rectangle(shape.x * k, shape.y * k, shape.width * k, shape.height * k);
      break;
    case 'polygon':
      polygon = { outer: shape.points.map(scale), holes: [] };
      break;
    case 'ellipse':
      polygon = ellipse(shape.cx * k, shape.cy * k, shape.rx * k, shape.ry * k, tolerance);
      break;
    case 'curve':
      polygon = {
        outer: flattenClosedCurve(
          shape.anchors.map((a) => ({ point: scale(a.point), in: scale(a.in), out: scale(a.out) })),
          tolerance,
        ),
        holes: [],
      };
      break;
  }
  return normalizeArea([polygon]);
}

const roomsOn = (state: MapState, layerId: string): RoomElement[] =>
  (findLayer(state, layerId)?.layer.elements ?? []).filter(isRoomElement);

/**
 * Adds an area (map pixels) as a room: rooms on the layer that it overlaps or touches merge with
 * it into one room (it keeps the first one's ID, place and textures), and their doors move onto
 * the new outline (ADR-0012). With `keepDoors`, doors on the seam stay in a piece of wall across
 * the opening (UI-8). Shared by `room.add` and the generators.
 */
export function addRoomArea(
  state: MapState,
  p: {
    readonly id: string;
    readonly layerId: string;
    readonly area: Area;
    readonly wall: TextureRef;
    readonly floor: TextureRef | null;
    readonly join: z.infer<typeof wallJoinSchema>;
    readonly wallColor?: SurfaceColor | null | undefined;
    readonly floorColor?: SurfaceColor | null | undefined;
    readonly keepDoors?: boolean;
  },
): CommandOutcome {
  const found = findLayer(state, p.layerId);
  if (!found)
    return fail('not_found', `No layer with ID "${p.layerId}". Use get_map_state to list layers.`);
  const added = p.area;
  const touching = roomsOn(state, p.layerId).filter((r) => areasConnect(r.polygons, added));
  const merged = touching.reduce<Area>((area, r) => unionAreas(area, r.polygons), added);
  const keep = touching[0];
  const id = keep?.id ?? p.id;
  if (!keep && isIdInUse(state, p.id))
    return fail('conflict', `ID "${p.id}" is already used in this map.`);
  // Merged into an existing room: that room keeps its look (UI-8).
  const wallColor = cleanSurfaceColor(p.wallColor);
  const floorColor = cleanSurfaceColor(p.floorColor);
  const room: RoomElement = keep
    ? { ...keep, polygons: toPolygons(merged) }
    : {
        id,
        kind: 'room',
        polygons: toPolygons(merged),
        wall: p.wall,
        floor: p.floor,
        ...(wallColor && { wallColor }),
        ...(floorColor && { floorColor }),
        join: p.join,
      };
  const seam = p.keepDoors === true ? seamDoors(found.layer.elements, touching, added) : [];
  const seamIds = new Set(seam.map((d) => d.portal.id));
  for (const n of seam.keys())
    if (isIdInUse(state, `${p.id}-door-wall-${String(n + 1)}`))
      return fail(
        'conflict',
        `ID "${p.id}-door-wall-${String(n + 1)}" is already used in this map.`,
      );
  // UI-9: a merged room has one floor; the parts that had another floor keep it as a floor fill
  // (pattern) over theirs: the other rooms first, then the new shape where it covers no room.
  const fills = floorFills(
    keep,
    touching.slice(1),
    { area: added, floor: p.floor, floorColor },
    p.id,
  );
  for (const f of fills)
    if (isIdInUse(state, f.id))
      return fail('conflict', `ID "${f.id}" is already used in this map.`);
  // The merged room takes the place of the first room it touched (layer order), else goes on top.
  const removed = new Set<Element>(touching);
  const next: Element[] = [];
  for (const e of found.layer.elements) {
    if (e === keep)
      next.push(room, ...fills); // fills right over the room's floor
    else if (!removed.has(e) && !seamIds.has(e.id)) next.push(e);
  }
  if (!keep) next.push(room);
  // Doors of the merged rooms move onto the new outline (ADR-0012).
  const oldHosts = new Map<string, Element>(touching.map((t) => [t.id, t]));
  const elements = reanchorPortals(next, oldHosts, [room], state.cellSizePx);
  // Doors on the seam: a wall piece across the opening carries each (UI-8).
  seam.forEach((d, n) => {
    const wallId = `${p.id}-door-wall-${String(n + 1)}`;
    elements.push(
      {
        id: wallId,
        kind: 'wall',
        points: [d.a, d.b],
        closed: false,
        wall: d.room.wall,
        ...(d.room.wallColor && { color: d.room.wallColor }),
        join: d.room.join,
      },
      { ...d.portal, host: { element: wallId, ring: 0 }, at: d.at },
    );
  });
  const outcome = setLayerElements(state, p.layerId, elements);
  // Doors and windows whose wall is now inside the room are gone: say so (no silent loss).
  const left = new Set(elements.map((e) => e.id));
  const gone = found.layer.elements
    .filter(isPortalElement)
    .filter((d) => oldHosts.has(d.host.element) && !left.has(d.id))
    .map((d) => `"${d.id}"`);
  if (!outcome.ok || gone.length === 0) return outcome;
  return {
    ...outcome,
    notes: [
      `${String(gone.length)} ${gone.length === 1 ? 'door or window was' : 'doors or windows were'} removed because their wall is now inside the merged room: ${gone.join(', ')}. ` +
        'To keep doors where a new room meets a room, turn on keepDoors ("Keep doors" in the room tool), or place doors again.',
    ],
  };
}

/**
 * Floor fills that keep the look of merged parts whose floor differs from the merged room's
 * (UI-9): one pattern per texture and colours, over the area only that part covered (the first room keeps its
 * floor as the room's floor; then the other rooms, then the new shape). A part without a floor
 * gets none (a pattern cannot take the room's floor away).
 */
function floorFills(
  base: RoomElement | undefined,
  others: readonly RoomElement[],
  added: {
    readonly area: Area;
    readonly floor: TextureRef | null;
    readonly floorColor: SurfaceColor | undefined;
  },
  idPrefix: string,
): Element[] {
  if (!base) return []; // a room on its own: nothing merged
  const key = (part: {
    readonly floor: TextureRef | null;
    readonly floorColor?: SurfaceColor | undefined;
  }) => JSON.stringify([part.floor, part.floorColor]);
  let covered: Area = base.polygons;
  const byLook = new Map<
    string,
    { texture: TextureRef; color: SurfaceColor | undefined; area: Area }
  >();
  for (const part of [
    ...others.map((r) => ({ area: r.polygons, floor: r.floor, floorColor: r.floorColor })),
    added,
  ]) {
    const own = subtractArea(part.area, covered);
    covered = unionAreas(covered, part.area);
    if (!part.floor || key(part) === key(base) || areaOf(own) < 1) continue;
    const entry = byLook.get(key(part));
    if (entry) entry.area = unionAreas(entry.area, own);
    else byLook.set(key(part), { texture: part.floor, color: part.floorColor, area: own });
  }
  return [...byLook.values()].map((f, i) => ({
    id: `${idPrefix}-floor-${String(i + 1)}`,
    kind: 'pattern',
    polygons: toPolygons(f.area),
    texture: f.texture,
    ...(f.color && { color: f.color }),
  }));
}

export const addRoom = defineCommand({
  type: 'room.add',
  mcpName: 'add_room',
  title: 'Add room',
  description:
    'Adds a room (floor area with walls around it) to a layer. Shapes: rectangle (x, y, width, height), ' +
    'polygon (points), ellipse (cx, cy, rx, ry; a circle when rx = ry) or curve (anchors with in/out handles). ' +
    'Coordinates are in cells by default (unit "cells"; top-left corner of the map is 0,0) or in pixels (unit "px"). ' +
    'A room that overlaps or touches other rooms on the layer is merged with them into one room with one shared outer wall; ' +
    'the merged room keeps the textures of the room it merges into. ' +
    'keepDoors: true keeps the doors on the seam (for a corridor drawn from door to door): each stays in a piece of wall across the opening; ' +
    'without it the seam is open and those doors go. ' +
    'wall and floor choose textures (see list_wall_styles); defaults are built in. ' +
    `wallColor and floorColor: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      shape: shapeSchema,
      unit: unitSchema,
      wall: textureRefSchema.default(DEFAULT_WALL),
      floor: textureRefSchema.nullable().default(DEFAULT_FLOOR),
      wallColor: surfaceColorSchema.nullable().optional(),
      floorColor: surfaceColorSchema.nullable().optional(),
      join: wallJoinSchema.default('bevel'),
      keepDoors: z.boolean().default(false),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'room-1',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 6, y: 3, width: 4, height: 3 },
  },
  apply(state, p) {
    if (!findLayer(state, p.layerId))
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const added = shapeArea(p.shape, p.unit, state.cellSizePx);
    if (added.length === 0)
      return fail('invalid_params', 'The shape has no area (are its points all on one line?).');
    return addRoomArea(state, { ...p, area: added });
  },
});

export const subtractRoom = defineCommand({
  type: 'room.subtract',
  mcpName: 'subtract_room',
  title: 'Cut out of rooms',
  description:
    'Cuts a shape out of every room on a layer (same shapes and units as add_room). Rooms that disappear completely are removed; ' +
    'a cut through the middle leaves a hole with its own wall.',
  params: z.object({ layerId: idSchema, shape: shapeSchema, unit: unitSchema }).strict(),
  example: { layerId: 'id-3', shape: { type: 'rectangle', x: 3, y: 3, width: 1, height: 1 } },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const cut = shapeArea(p.shape, p.unit, state.cellSizePx);
    // A room is hit when the cut overlaps it with some area (touching edges do not count).
    const hit = new Set(
      roomsOn(state, p.layerId)
        .filter((r) => areaOf(intersectAreas(r.polygons, cut)) > 0)
        .map((r) => r.id),
    );
    if (hit.size === 0)
      return fail(
        'not_found',
        'The shape does not overlap any room on this layer; nothing was cut.',
      );
    // Hit rooms keep their place with the new area, or disappear when nothing is left.
    const next: Element[] = [];
    const newRooms: RoomElement[] = [];
    const oldHosts = new Map<string, Element>();
    for (const element of found.layer.elements) {
      if (!hit.has(element.id) || !isRoomElement(element)) {
        next.push(element);
        continue;
      }
      oldHosts.set(element.id, element);
      const rest = subtractArea(element.polygons, cut);
      if (rest.length === 0) continue;
      const room: RoomElement = { ...element, polygons: toPolygons(rest) };
      newRooms.push(room);
      next.push(room);
    }
    return setLayerElements(
      state,
      p.layerId,
      reanchorPortals(next, oldHosts, newRooms, state.cellSizePx),
    );
  },
});

export const drawWall = defineCommand({
  type: 'wall.draw',
  mcpName: 'draw_wall',
  title: 'Draw wall',
  description:
    'Draws a free wall (not part of a room) along points, open or closed. Units as in add_room (cells by default). ' +
    `wall chooses the texture (see list_wall_styles). color: ${COLOR_TEXT}`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      points: z.array(pointSchema).min(2),
      closed: z.boolean().default(false),
      unit: unitSchema,
      wall: textureRefSchema.default(DEFAULT_WALL),
      color: surfaceColorSchema.nullable().optional(),
      join: wallJoinSchema.default('bevel'),
      index: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'wall-1',
    layerId: 'id-3',
    points: [
      { x: 12, y: 2 },
      { x: 12, y: 8 },
      { x: 16, y: 8 },
    ],
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const points = p.points.map((pt) => ({ x: pt.x * k, y: pt.y * k }));
    const distinct = new Set(points.map((pt) => `${pt.x},${pt.y}`));
    if (distinct.size < 2)
      return fail('invalid_params', 'A wall needs at least two different points.');
    const color = cleanSurfaceColor(p.color);
    const wall = {
      id: p.id,
      kind: 'wall',
      points,
      closed: p.closed,
      wall: p.wall,
      ...(color && { color }),
      join: p.join,
    };
    const index = Math.min(p.index ?? found.layer.elements.length, found.layer.elements.length);
    return patchLayer(state, p.layerId, [], [{ index, element: wall }]);
  },
});

/** The element with this ID and the layer it is on. */
function findElementLayer(
  state: MapState,
  id: string,
): { element: Element; layer: Layer } | undefined {
  for (const floor of state.floors)
    for (const layer of floor.layers) {
      const element = layer.elements.find((e) => e.id === id);
      if (element) return { element, layer };
    }
  return undefined;
}

export const extendWall = defineCommand({
  type: 'wall.extend',
  mcpName: 'extend_wall',
  title: 'Extend wall',
  description:
    'Continues an open free wall from one of its ends (at "start" or "end") through more points, so it stays one wall with real corners ' +
    '(instead of a second wall meeting it). points are the new points after that end, in order; units as in add_room (cells by default). ' +
    'Doors and windows on the wall keep their places.',
  params: z
    .object({
      id: idSchema,
      at: z.enum(['start', 'end']),
      points: z.array(pointSchema).min(1),
      unit: unitSchema,
    })
    .strict(),
  example: { id: 'id-10', at: 'end', points: [{ x: 13, y: 5 }] },
  apply(state, p) {
    const found = findElementLayer(state, p.id);
    if (!found || !isWallElement(found.element))
      return fail('not_found', `No free wall with ID "${p.id}". Use get_map_state to list walls.`);
    const wall = found.element;
    if (wall.closed) return fail('invalid_params', 'A closed wall has no end to continue.');
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const end = p.at === 'end' ? wall.points.at(-1) : wall.points[0];
    const added: Point[] = [];
    for (const pt of p.points) {
      const q = { x: pt.x * k, y: pt.y * k };
      const prev = added.at(-1) ?? end;
      if (prev?.x !== q.x || prev.y !== q.y) added.push(q);
    }
    if (added.length === 0)
      return fail('no_change', 'The new points are the end the wall already has.');
    const points =
      p.at === 'end' ? [...wall.points, ...added] : [...added.toReversed(), ...wall.points];
    // Portals are placed by distance from the wall's start: moving the start shifts them.
    let shift = 0;
    if (p.at === 'start') {
      let prev = wall.points[0];
      for (const q of added) {
        if (prev) shift += Math.hypot(q.x - prev.x, q.y - prev.y);
        prev = q;
      }
    }
    const changed = new Map<string, Element>([[wall.id, { ...wall, points }]]);
    if (shift > 0)
      for (const e of found.layer.elements)
        if (isPortalElement(e) && e.host.element === wall.id)
          changed.set(e.id, { ...e, at: e.at + shift });
    const insert = found.layer.elements.flatMap((element, index) => {
      const next = changed.get(element.id);
      return next ? [{ index, element: next }] : [];
    });
    return patchLayer(state, found.layer.id, [...changed.keys()], insert);
  },
});

function toPolygons(area: Area): RoomElement['polygons'] {
  return area.map((p) => ({ outer: [...p.outer], holes: p.holes.map((h) => [...h]) }));
}
