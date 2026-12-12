import { z } from 'zod';
import { DEFAULT_PATH, isPathElement, type PathElement } from '../../elements/path';
import {
  cleanSurfaceColor,
  COLOR_TEXT,
  surfaceColorSchema,
  type SurfaceColor,
} from '../../elements/surface-color';
import { pointSchema, textureRefSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import { defineCommand } from '../define';
import { fail } from '../types';
import { setLayerElements } from './layer-diff';
import { patchLayer } from './patch';

/** The look of a path besides texture and width, every value given; lengths in map pixels. */
interface PathLook {
  readonly fadeStart: number;
  readonly fadeEnd: number;
  readonly softEdge: number;
  readonly flip: boolean;
  readonly offset: number;
  readonly taperStart: number;
  readonly taperEnd: number;
  readonly smoothness: number;
  readonly color: SurfaceColor | null;
}

const PLAIN: PathLook = {
  fadeStart: 0,
  fadeEnd: 0,
  softEdge: 0,
  flip: false,
  offset: 0,
  taperStart: 0,
  taperEnd: 0,
  smoothness: 1,
  color: null,
};

/** The look as stored: only what differs from a plain path. */
function storedLook(look: PathLook) {
  const color = cleanSurfaceColor(look.color);
  // 1 is the same place in the texture as 0.
  const offset = look.offset % 1;
  return {
    ...(look.fadeStart > 0 && { fadeStart: look.fadeStart }),
    ...(look.fadeEnd > 0 && { fadeEnd: look.fadeEnd }),
    ...(look.softEdge > 0 && { softEdge: look.softEdge }),
    ...(look.flip && { flip: true as const }),
    ...(offset > 0 && { offset }),
    ...(look.taperStart > 0 && { taperStart: look.taperStart }),
    ...(look.taperEnd > 0 && { taperEnd: look.taperEnd }),
    ...(look.smoothness < 1 && { smoothness: look.smoothness }),
    ...(color && { color }),
  };
}

const LENGTHS = ['fadeStart', 'fadeEnd', 'taperStart', 'taperEnd'] as const;

/** Parameters of both commands; lengths in the command's unit. */
const lookParams = {
  fadeStart: z.number().min(0).optional(),
  fadeEnd: z.number().min(0).optional(),
  softEdge: z.number().min(0).max(1).optional(),
  flip: z.boolean().optional(),
  offset: z.number().min(0).max(1).optional(),
  taperStart: z.number().min(0).optional(),
  taperEnd: z.number().min(0).optional(),
  smoothness: z.number().min(0).max(1).optional(),
  color: surfaceColorSchema.nullable().optional(),
};

/** `base` with the given parameters over it; `k` turns lengths into map pixels. */
function changedLook(
  base: Partial<PathLook> | PathElement,
  change: z.infer<z.ZodObject<typeof lookParams>>,
  k: number,
): PathLook {
  const given = Object.fromEntries(
    Object.keys(PLAIN).flatMap((key) => {
      const value = change[key as keyof PathLook];
      if (value === undefined) return [];
      const length = (LENGTHS as readonly string[]).includes(key);
      return [[key, length ? Number(value) * k : value]];
    }),
  );
  const before = Object.fromEntries(
    Object.keys(PLAIN).flatMap((key) => {
      const value = (base as Partial<PathLook>)[key as keyof PathLook];
      return value === undefined ? [] : [[key, value]];
    }),
  );
  return { ...PLAIN, ...before, ...given };
}

const LOOK_TEXT =
  'fadeStart and fadeEnd let an open path run out softly over that length at its start or end (same unit; 0 = a hard end, e.g. at a door); ' +
  'taperStart and taperEnd let it narrow to a point over that length (a stream, a claw mark); ' +
  'softEdge (0–1) softens its sides into the ground below; smoothness (0–1, default 1) is how round its corners run, 0 gives straight pieces; ' +
  'flip mirrors the texture across the path (a cliff then faces the other way); offset (0–1) is where in the texture it starts, so that paths side by side differ; ' +
  `color: ${COLOR_TEXT}`;

export const drawPath = defineCommand({
  type: 'path.draw',
  mcpName: 'draw_path',
  title: 'Draw path',
  description:
    'Draws a path (road, river, trail, cliff edge) along points, open or closed (loop). The path runs as a smooth curve: the points are control points ' +
    '(it passes through the middle of each segment and, when open, through its first and last point), like DungeonDraft paths. ' +
    'texture: a pack path texture (search_assets kind "paths") or built-in path-trail / path-cobble. width: band width (same unit); default the texture\'s own height. ' +
    `Units as in add_room (cells by default). ${LOOK_TEXT}`,
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      points: z.array(pointSchema).min(2),
      closed: z.boolean().default(false),
      unit: z.enum(['cells', 'px']).default('cells'),
      texture: textureRefSchema.default(DEFAULT_PATH),
      width: z.number().positive().optional(),
      ...lookParams,
      index: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'path-1',
    layerId: 'id-3',
    points: [
      { x: 1, y: 15 },
      { x: 6, y: 12 },
      { x: 12, y: 16 },
      { x: 18, y: 13 },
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
    if (new Set(points.map((pt) => `${String(pt.x)},${String(pt.y)}`)).size < 2)
      return fail('invalid_params', 'A path needs at least two different points.');
    if (p.closed && points.length < 3)
      return fail('invalid_params', 'A closed path needs at least three points.');
    const path: PathElement = {
      id: p.id,
      kind: 'path',
      points,
      closed: p.closed,
      texture: p.texture,
      width: p.width === undefined ? null : p.width * k,
      ...storedLook(changedLook({}, p, k)),
    };
    const index = Math.min(p.index ?? found.layer.elements.length, found.layer.elements.length);
    return patchLayer(state, p.layerId, [], [{ index, element: path }]);
  },
});

export const updatePath = defineCommand({
  type: 'path.update',
  mcpName: 'update_path',
  title: 'Change path',
  description:
    'Changes a path after it was drawn (one undo step): its points (all of them, in order; units as in add_room, cells by default), ' +
    "closed or open, texture and width (null: the texture's own height). reverse: true turns its direction round, with its fades and points. " +
    `Leave out what stays the same. ${LOOK_TEXT}`,
  params: z
    .object({
      id: idSchema,
      points: z.array(pointSchema).min(2).optional(),
      unit: z.enum(['cells', 'px']).default('cells'),
      closed: z.boolean().optional(),
      texture: textureRefSchema.optional(),
      width: z.number().positive().nullable().optional(),
      reverse: z.literal(true).optional(),
      ...lookParams,
    })
    .strict(),
  example: {
    id: 'id-12',
    points: [
      { x: 1, y: 15 },
      { x: 6, y: 11 },
      { x: 12, y: 16 },
      { x: 15, y: 14 },
    ],
  },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    for (const floor of state.floors) {
      for (const layer of floor.layers) {
        const element = layer.elements.find((e) => e.id === p.id);
        if (!element) continue;
        if (!isPathElement(element))
          return fail('invalid_params', `Element "${p.id}" is a ${element.kind}, not a path.`);
        const points = p.points?.map((pt) => ({ x: pt.x * k, y: pt.y * k })) ?? element.points;
        const closed = p.closed ?? element.closed;
        if (new Set(points.map((pt) => `${String(pt.x)},${String(pt.y)}`)).size < 2)
          return fail('invalid_params', 'A path needs at least two different points.');
        if (closed && points.length < 3)
          return fail('invalid_params', 'A closed path needs at least three points.');
        const width = p.width === undefined ? element.width : p.width === null ? null : p.width * k;
        const changed = changedLook(element, p, k);
        const look: PathLook = p.reverse
          ? {
              ...changed,
              fadeStart: changed.fadeEnd,
              fadeEnd: changed.fadeStart,
              taperStart: changed.taperEnd,
              taperEnd: changed.taperStart,
            }
          : changed;
        const next: PathElement = {
          id: element.id,
          kind: 'path',
          points: p.reverse ? [...points].reverse() : points,
          closed,
          texture: p.texture ?? element.texture,
          width,
          ...storedLook(look),
        };
        if (JSON.stringify(next) === JSON.stringify(element))
          return fail('no_change', 'Nothing changed: the path already looks like this.');
        return setLayerElements(
          state,
          layer.id,
          layer.elements.map((e) => (e === element ? next : e)),
        );
      }
    }
    return fail('not_found', `No path with ID "${p.id}". Use get_map_state to list elements.`);
  },
});
