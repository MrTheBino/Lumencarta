import {
  areaOf,
  areasConnect,
  intersectAreas,
  subtractArea,
  unionAreas,
  type Area,
} from '@lumencarta/geometry';
import { z } from 'zod';
import {
  DEFAULT_WATER,
  hexColorSchema,
  isWaterElement,
  type WaterElement,
} from '../../elements/water';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail } from '../types';
import { setLayerElements } from './layer-diff';
import { shapeArea, shapeSchema, unitSchema } from './rooms';

const waterOn = (state: MapState, layerId: string): WaterElement[] =>
  (findLayer(state, layerId)?.layer.elements ?? []).filter(isWaterElement);

const polygonsOf = (area: Area): WaterElement['polygons'] =>
  area.map((p) => ({ outer: [...p.outer], holes: p.holes.map((h) => [...h]) }));

export const addWater = defineCommand({
  type: 'water.add',
  mcpName: 'add_water',
  title: 'Add water',
  description:
    'Adds water (lake, pond, sea) in a shape like add_room (cells by default). Water that overlaps or touches other water on the layer merges with it ' +
    '(keeping the existing colours). Colours are six hex digits: shallow at the shore, deep from blend cells inwards (defaults like DungeonDraft: ' +
    'deep "3aa19a", shallow "8bceb0", blend 1.5). shoreline draws a dark shore line with ripples. Cut islands with subtract_water.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      shape: shapeSchema,
      unit: unitSchema,
      deep: hexColorSchema.default(DEFAULT_WATER.deep),
      shallow: hexColorSchema.default(DEFAULT_WATER.shallow),
      blend: z.number().positive().max(100).default(DEFAULT_WATER.blend),
      shoreline: z.boolean().default(true),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'water-1',
    layerId: 'id-3',
    shape: { type: 'ellipse', cx: 20, cy: 14, rx: 4, ry: 3 },
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const added = shapeArea(p.shape, p.unit, state.cellSizePx);
    if (added.length === 0)
      return fail('invalid_params', 'The shape has no area (are its points all on one line?).');
    const touching = waterOn(state, p.layerId).filter((w) => areasConnect(w.polygons, added));
    const keep = touching[0];
    if (!keep && isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const merged = touching.reduce<Area>((area, w) => unionAreas(area, w.polygons), added);
    const water: WaterElement = keep
      ? { ...keep, polygons: polygonsOf(merged) }
      : {
          id: p.id,
          kind: 'water',
          polygons: polygonsOf(merged),
          deep: p.deep,
          shallow: p.shallow,
          blend: p.blend,
          shoreline: p.shoreline,
        };
    const removed = new Set<Element>(touching);
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (e === keep) next.push(water);
      else if (!removed.has(e)) next.push(e);
    }
    if (!keep) next.push(water);
    return setLayerElements(state, p.layerId, next);
  },
});

export const subtractWater = defineCommand({
  type: 'water.subtract',
  mcpName: 'subtract_water',
  title: 'Cut out of water',
  description:
    'Cuts a shape out of the water on a layer (shapes and units as add_room): an island inside a lake, or a cut at its edge. Water that disappears is removed.',
  params: z.object({ layerId: idSchema, shape: shapeSchema, unit: unitSchema }).strict(),
  example: { layerId: 'id-3', shape: { type: 'ellipse', cx: 24, cy: 14.5, rx: 0.5, ry: 0.5 } },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const cut = shapeArea(p.shape, p.unit, state.cellSizePx);
    const hit = new Set(
      waterOn(state, p.layerId)
        .filter((w) => areaOf(intersectAreas(w.polygons, cut)) > 0)
        .map((w) => w.id),
    );
    if (hit.size === 0)
      return fail(
        'not_found',
        'The shape does not overlap any water on this layer; nothing was cut.',
      );
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (!hit.has(e.id) || !isWaterElement(e)) {
        next.push(e);
        continue;
      }
      const rest = subtractArea(e.polygons, cut);
      if (rest.length > 0) next.push({ ...e, polygons: polygonsOf(rest) });
    }
    return setLayerElements(state, p.layerId, next);
  },
});
