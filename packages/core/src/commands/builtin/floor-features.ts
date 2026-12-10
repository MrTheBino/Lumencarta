/**
 * Phase 12: the height of floors, ways between floors (stairs, ladders, trapdoors) and openings in
 * a floor through which the floor below shows.
 */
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
  CONNECTION_TYPES,
  isConnectionElement,
  isOpeningElement,
  type ConnectionElement,
  type OpeningElement,
} from '../../elements/floors';
import { textureRefSchema } from '../../elements/structure';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';
import { setLayerElements } from './layer-diff';
import { shapeArea, shapeSchema, unitSchema } from './rooms';
import { changeElement } from './styles';

export const setStoryHeight = defineCommand({
  type: 'map.setStoryHeight',
  mcpName: 'set_story_height',
  title: 'Change floor height',
  description:
    "Sets the height of every floor in grid cells (default 4, Foundry's default level height). In the Foundry scene, floor i spans i × height to " +
    '(i + 1) × height of elevation (lowest floor first). null goes back to the default.',
  params: z.object({ cells: z.number().int().min(1).max(100).nullable() }).strict(),
  example: { cells: 3 },
  apply(state, p) {
    const { storyHeightCells: before, ...rest } = state;
    const next: MapState = p.cells === null ? rest : { ...rest, storyHeightCells: p.cells };
    return succeed(next, { type: 'map.setStoryHeight', params: { cells: before ?? null } });
  },
});

const rectParams = {
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  unit: unitSchema,
};

export const addConnection = defineCommand({
  type: 'connection.add',
  mcpName: 'add_connection',
  title: 'Add stairs',
  description:
    "Adds stairs, a ladder or a trapdoor (type) leading from this layer's floor to another floor (toFloor, a floor ID). x, y, width, height is the " +
    'rectangle it takes (cells by default; x, y the upper left corner). Put it on both floors only once: it works both ways. texture: a pack ' +
    'image for its look (search_assets); without one Lumencarta draws its own. In Foundry it becomes a Change Level region on both floors.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      type: z.enum(CONNECTION_TYPES).default('stairs'),
      ...rectParams,
      toFloor: idSchema,
      texture: textureRefSchema.nullable().default(null),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'stairs-1',
    layerId: 'id-3',
    type: 'stairs',
    x: 3,
    y: 2,
    width: 1,
    height: 2,
    toFloor: 'id-5',
  },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (!state.floors.some((f) => f.id === p.toFloor))
      return fail(
        'not_found',
        `No floor with ID "${p.toFloor}". Use get_map_state to list floors.`,
      );
    if (found.floor.id === p.toFloor)
      return fail('invalid_params', 'toFloor must be another floor than the one the layer is on.');
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    const connection: ConnectionElement = {
      id: p.id,
      kind: 'connection',
      type: p.type,
      x: p.x * k,
      y: p.y * k,
      width: p.width * k,
      height: p.height * k,
      toFloor: p.toFloor,
      texture: p.texture,
    };
    return setLayerElements(state, p.layerId, [...found.layer.elements, connection]);
  },
});

export const updateConnection = defineCommand({
  type: 'connection.update',
  mcpName: 'update_connection',
  title: 'Change stairs',
  description:
    'Changes stairs, a ladder or a trapdoor (one undo step): type, rectangle (x, y, width, height; cells by default), toFloor, texture ' +
    "(null: Lumencarta's own look). Leave out what stays the same.",
  params: z
    .object({
      id: idSchema,
      type: z.enum(CONNECTION_TYPES).optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      unit: unitSchema,
      toFloor: idSchema.optional(),
      texture: textureRefSchema.nullable().optional(),
    })
    .strict(),
  example: { id: 'id-16', type: 'ladder' },
  apply(state, p) {
    const k = p.unit === 'cells' ? state.cellSizePx : 1;
    if (p.toFloor !== undefined && !state.floors.some((f) => f.id === p.toFloor))
      return fail(
        'not_found',
        `No floor with ID "${p.toFloor}". Use get_map_state to list floors.`,
      );
    return changeElement(state, p.id, 'connection', isConnectionElement, (e, layer) => {
      const own = state.floors.find((f) => f.layers.some((l) => l.elements === layer));
      if (p.toFloor !== undefined && own?.id === p.toFloor)
        return 'toFloor must be another floor than the one the connection is on.';
      const scaled = (v: number | undefined) => (v === undefined ? undefined : v * k);
      const change = {
        type: p.type,
        x: scaled(p.x),
        y: scaled(p.y),
        width: scaled(p.width),
        height: scaled(p.height),
        toFloor: p.toFloor,
        texture: p.texture,
      };
      return {
        ...e,
        ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)),
      };
    });
  },
});

const polygonsOf = (area: Area): OpeningElement['polygons'] =>
  area.map((p) => ({ outer: [...p.outer], holes: p.holes.map((h) => [...h]) }));

export const addOpening = defineCommand({
  type: 'opening.add',
  mcpName: 'add_opening',
  title: 'Cut opening into floor',
  description:
    "Cuts an opening into the floor of this layer's floor in a shape (as in add_room; cells by default): a gallery, a hole or a stairwell. " +
    'There the floor below shows through (and in the Foundry scene the level below is visible). Openings that touch merge.',
  params: z
    .object({ id: idSchema, layerId: idSchema, shape: shapeSchema, unit: unitSchema })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'hole-1',
    layerId: 'id-6',
    shape: { type: 'rectangle', x: 8, y: 3, width: 2, height: 2 },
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
    const touching = found.layer.elements
      .filter(isOpeningElement)
      .filter((e) => areasConnect(e.polygons, added));
    const keep = touching[0];
    if (!keep && isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const merged = touching.reduce<Area>((area, e) => unionAreas(area, e.polygons), added);
    const opening: OpeningElement = keep
      ? { ...keep, polygons: polygonsOf(merged) }
      : { id: p.id, kind: 'opening', polygons: polygonsOf(merged) };
    const removed = new Set<Element>(touching);
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (e === keep) next.push(opening);
      else if (!removed.has(e)) next.push(e);
    }
    if (!keep) next.push(opening);
    return setLayerElements(state, p.layerId, next);
  },
});

export const cutOpening = defineCommand({
  type: 'opening.subtract',
  mcpName: 'close_opening',
  title: 'Close opening',
  description:
    'Closes part of the openings on a layer again in a shape (as in add_room; cells by default); openings that are closed completely are removed.',
  params: z.object({ layerId: idSchema, shape: shapeSchema, unit: unitSchema }).strict(),
  example: { layerId: 'id-6', shape: { type: 'rectangle', x: 3, y: 4, width: 1, height: 1 } },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const cut = shapeArea(p.shape, p.unit, state.cellSizePx);
    const hit = new Set(
      found.layer.elements
        .filter(isOpeningElement)
        .filter((e) => areaOf(intersectAreas(e.polygons, cut)) > 0)
        .map((e) => e.id),
    );
    if (hit.size === 0)
      return fail(
        'not_found',
        'The shape does not overlap any opening on this layer; nothing was closed.',
      );
    const next: Element[] = [];
    for (const e of found.layer.elements) {
      if (!hit.has(e.id) || !isOpeningElement(e)) {
        next.push(e);
        continue;
      }
      const rest = subtractArea(e.polygons, cut);
      if (rest.length > 0) next.push({ ...e, polygons: polygonsOf(rest) });
    }
    return setLayerElements(state, p.layerId, next);
  },
});
