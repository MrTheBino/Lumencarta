/**
 * Phase 13 (ADR-0021): the mood brush. Paint lives in `paint` elements, one per mode and colour on
 * a layer; strokes and fills of that mode and colour go into it (created when needed), erasing
 * works on all paint of the layer.
 */
import { z } from 'zod';
import {
  DEFAULT_PAINT_COLOR,
  isPaintElement,
  PAINT_MODES,
  PAINT_PER_CELL,
  type PaintElement,
} from '../../elements/paint';
import { isRoomElement, pointSchema } from '../../elements/structure';
import { colorSchema } from '../../model/color';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { fillArea, paintStroke } from '../../terrain/brush';
import { SplatRaster } from '../../terrain/raster';
import { defineCommand } from '../define';
import { fail, type CommandOutcome } from '../types';
import { setLayerElements } from './layer-diff';
import { shapeArea, shapeSchema } from './rooms';
import { changeElement } from './styles';
import type { Area } from '@lumencarta/geometry';

const unitSchema = z.enum(['cells', 'px']).default('cells');
const fraction = z.number().min(0).max(1);

/** What a stroke or fill paints with: mode and colour (or erase). */
const targetFields = {
  mode: z.enum(PAINT_MODES).default('darken'),
  color: colorSchema.optional(),
  erase: z.boolean().default(false),
};

/** Deterministic seed from the stroke's points (as the terrain brush). */
function seedOf(points: readonly { x: number; y: number }[]): number {
  let h = 2166136261;
  for (const p of points) {
    for (const v of [p.x, p.y]) {
      h ^= Math.round(v * 16);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

/**
 * Paints (slot 1) into the layer's paint of this mode and colour, created with `newId` if needed,
 * or erases (slot 0) from every paint of the layer. Empty paint elements are removed.
 */
function changePaint(
  state: MapState,
  p: {
    readonly layerId: string;
    readonly id: string;
    readonly mode: PaintElement['mode'];
    readonly color?: string | undefined;
    readonly erase: boolean;
  },
  change: (raster: SplatRaster, slot: number) => number,
): CommandOutcome {
  const found = findLayer(state, p.layerId);
  if (!found)
    return fail('not_found', `No layer with ID "${p.layerId}". Use get_map_state to list layers.`);
  const color = p.color ?? DEFAULT_PAINT_COLOR[p.mode];
  const raster = (e: PaintElement) =>
    new SplatRaster(state.widthCells, state.heightCells, 2, e.tiles, PAINT_PER_CELL);
  let changed = 0;
  const next: Element[] = [];
  if (p.erase) {
    for (const e of found.layer.elements) {
      if (!isPaintElement(e)) {
        next.push(e);
        continue;
      }
      const r = raster(e);
      const n = change(r, 0);
      changed += n;
      const tiles = n > 0 ? r.toTiles() : e.tiles;
      if (Object.keys(tiles).length > 0) next.push(n > 0 ? { ...e, tiles } : e);
    }
  } else {
    const existing = found.layer.elements
      .filter(isPaintElement)
      .find((e) => e.mode === p.mode && e.color === color);
    if (!existing && isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const paint: PaintElement = existing ?? {
      id: p.id,
      kind: 'paint',
      mode: p.mode,
      color,
      opacity: 1,
      tiles: {},
    };
    const r = raster(paint);
    changed = change(r, 1);
    const painted = { ...paint, tiles: r.toTiles() };
    for (const e of found.layer.elements) next.push(e === existing ? painted : e);
    if (!existing) next.push(painted);
  }
  if (changed === 0)
    return fail(
      'no_change',
      p.erase
        ? 'Nothing changed: there is no mood paint there on this layer.'
        : 'Nothing changed: the area is outside the map or already painted so.',
    );
  return setLayerElements(state, p.layerId, next);
}

export const paintMood = defineCommand({
  type: 'paint.stroke',
  mcpName: 'paint_mood',
  title: 'Paint mood',
  description:
    'Paints one soft brush stroke of mood along points (one undo step): mode "darken" (gloom, soot, grime along walls and in corners; the default), ' +
    '"tint" (lays a colour over: blood, moss) or "lighten" (a lit patch, mist), in color ("rrggbb"; a fitting default per mode). ' +
    'Strokes of the same mode and colour on a layer add up in one paint element; erase: true removes mood paint of every kind there. ' +
    'size is the brush diameter, softness 0 (hard) to 1, strength 0–1, fray 0–1 (irregular edge). Units as in add_room (cells by default). ' +
    'Paint lies on floors and walls of its layer, under its objects, and is lit like them.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      points: z.array(pointSchema).min(1),
      unit: unitSchema,
      ...targetFields,
      size: z.number().positive().default(2),
      softness: fraction.default(0.8),
      strength: fraction.default(0.5),
      fray: fraction.default(0.3),
      seed: z.number().int().min(0).optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'gloom-1',
    layerId: 'id-3',
    points: [
      { x: 2, y: 2 },
      { x: 6, y: 2 },
    ],
    size: 1.5,
    strength: 0.6,
  },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const points = p.points.map((q) => ({ x: q.x * k, y: q.y * k }));
    return changePaint(state, p, (raster, slot) =>
      paintStroke(raster, state.cellSizePx, {
        points,
        radius: (p.size * k) / 2,
        softness: p.softness,
        opacity: p.strength,
        fray: p.fray,
        seed: p.seed ?? seedOf(points),
        slot,
      }),
    );
  },
});

export const fillMood = defineCommand({
  type: 'paint.fill',
  mcpName: 'fill_mood',
  title: 'Fill mood',
  description:
    'Fills an area with mood paint (one undo step): a shape (as in add_room) or the floor of a room (roomId); mode, color and erase as in paint_mood. ' +
    'softEdge fades it in over that distance inside the edge (same unit), strength 0–1.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      shape: shapeSchema.optional(),
      roomId: idSchema.optional(),
      unit: unitSchema,
      ...targetFields,
      softEdge: z.number().min(0).default(0.5),
      strength: fraction.default(0.5),
    })
    .strict(),
  generatedIds: ['id'],
  example: { id: 'gloom-2', layerId: 'id-3', roomId: 'id-8', softEdge: 1, strength: 0.4 },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    if ((p.shape === undefined) === (p.roomId === undefined))
      return fail('invalid_params', 'Give either shape or roomId, not both.');
    let area: Area;
    if (p.roomId !== undefined) {
      const room = state.floors
        .flatMap((f) => f.layers)
        .flatMap((l) => l.elements)
        .find((e) => e.id === p.roomId);
      if (!room || !isRoomElement(room))
        return fail('not_found', `No room with ID "${p.roomId}". Use get_map_state to find rooms.`);
      area = room.polygons;
    } else {
      area = shapeArea(
        p.shape ?? { type: 'rectangle', x: 0, y: 0, width: 1, height: 1 },
        p.unit,
        state.cellSizePx,
      );
    }
    return changePaint(state, p, (raster, slot) =>
      fillArea(raster, state.cellSizePx, area, slot, p.strength, p.softEdge * k),
    );
  },
});

export const updateMood = defineCommand({
  type: 'paint.update',
  mcpName: 'update_mood',
  title: 'Change mood paint',
  description:
    'Changes mood paint (one undo step): mode ("darken", "tint", "lighten"), color ("rrggbb"), opacity 0–1 of the whole paint. Leave out what stays the same.',
  params: z
    .object({
      id: idSchema,
      mode: z.enum(PAINT_MODES).optional(),
      color: colorSchema.optional(),
      opacity: fraction.optional(),
    })
    .strict(),
  example: { id: 'id-18', opacity: 0.7 },
  apply(state, p) {
    return changeElement(state, p.id, 'mood paint', isPaintElement, (e) => ({
      ...e,
      ...(p.mode !== undefined && { mode: p.mode }),
      ...(p.color !== undefined && { color: p.color }),
      ...(p.opacity !== undefined && { opacity: p.opacity }),
    }));
  },
});
