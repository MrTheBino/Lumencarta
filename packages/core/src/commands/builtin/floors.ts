import { z } from 'zod';
import { createFloor, createLayer } from '../../model/factory';
import { findFloor, insertAt, isIdInUse, removeAt, replaceAt } from '../../model/queries';
import { floorSchema, idSchema, nameSchema } from '../../model/schema';
import { tracingFields, type TracingImage } from '../../model/tracing';
import type { Floor } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

const indexSchema = z.number().int().min(0);

const notFound = (id: string) =>
  fail('not_found', `No floor with ID "${id}". Use get_map_state to list floors.`);

export const addFloor = defineCommand({
  type: 'floor.add',
  mcpName: 'add_floor',
  title: 'Add floor',
  description:
    'Adds a floor (storey) with one empty layer. Floors are ordered bottom to top; `index` 0 is ' +
    'the lowest. Without `index` the floor goes on top.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      name: nameSchema,
      layerName: nameSchema.default('Main'),
      index: indexSchema.optional(),
    })
    .strict(),
  generatedIds: ['id', 'layerId'],
  example: { id: 'floor-upper', layerId: 'layer-upper', name: 'Upper floor' },
  apply(state, p) {
    for (const id of [p.id, p.layerId]) {
      if (isIdInUse(state, id)) return fail('conflict', `ID "${id}" is already used in this map.`);
    }
    if (p.id === p.layerId) return fail('conflict', 'Floor and layer need different IDs.');
    const floor = createFloor(p.id, p.name, createLayer(p.layerId, p.layerName));
    const floors = insertAt(state.floors, p.index ?? state.floors.length, floor);
    return succeed({ ...state, floors }, { type: 'floor.remove', params: { id: p.id } });
  },
});

export const removeFloor = defineCommand({
  type: 'floor.remove',
  mcpName: 'remove_floor',
  title: 'Remove floor',
  description:
    'Removes a floor with all its layers and elements. The last floor cannot be removed.',
  params: z.object({ id: idSchema }).strict(),
  example: { id: 'id-2' },
  apply(state, p) {
    const found = findFloor(state, p.id);
    if (!found) return notFound(p.id);
    if (state.floors.length === 1) {
      return fail('conflict', 'A map needs at least one floor; the last floor cannot be removed.');
    }
    return succeed(
      { ...state, floors: removeAt(state.floors, found.floorIndex) },
      { type: 'floor.restore', params: { floor: found.floor, index: found.floorIndex } },
    );
  },
});

/** Inverse of `floor.remove`: puts a removed floor back, with everything on it. */
export const restoreFloor = defineCommand({
  type: 'floor.restore',
  mcpName: 'restore_floor',
  title: 'Restore floor',
  description: 'Internal: puts back a removed floor with all its content.',
  internal: true,
  params: z.object({ floor: floorSchema, index: indexSchema }).strict(),
  example: {
    floor: {
      id: 'floor-x',
      name: 'Cellar',
      layers: [{ id: 'layer-x', name: 'Main', visible: true, elements: [] }],
    },
    index: 0,
  },
  apply(state, p) {
    const floor: Floor = p.floor;
    const ids = [floor.id, ...floor.layers.flatMap((l) => [l.id, ...l.elements.map((e) => e.id)])];
    const taken = ids.find((id) => isIdInUse(state, id));
    if (taken !== undefined) return fail('conflict', `ID "${taken}" is already used in this map.`);
    return succeed(
      { ...state, floors: insertAt(state.floors, p.index, floor) },
      { type: 'floor.remove', params: { id: floor.id } },
    );
  },
});

export const renameFloor = defineCommand({
  type: 'floor.rename',
  mcpName: 'rename_floor',
  title: 'Rename floor',
  description: 'Renames a floor.',
  params: z.object({ id: idSchema, name: nameSchema }).strict(),
  example: { id: 'id-2', name: 'Cellar' },
  apply(state, p) {
    const found = findFloor(state, p.id);
    if (!found) return notFound(p.id);
    const floors = replaceAt(state.floors, found.floorIndex, { ...found.floor, name: p.name });
    return succeed(
      { ...state, floors },
      { type: 'floor.rename', params: { id: p.id, name: found.floor.name } },
    );
  },
});

export const moveFloor = defineCommand({
  type: 'floor.move',
  mcpName: 'move_floor',
  title: 'Move floor',
  description: 'Moves a floor to a new position in the bottom-to-top order (0 = lowest).',
  params: z.object({ id: idSchema, index: indexSchema }).strict(),
  example: { id: 'id-2', index: 1 },
  apply(state, p) {
    const found = findFloor(state, p.id);
    if (!found) return notFound(p.id);
    if (p.index >= state.floors.length) {
      return fail(
        'invalid_params',
        `Index ${p.index} is out of range; this map has ${state.floors.length} floor(s) (0–${state.floors.length - 1}).`,
      );
    }
    const floors = insertAt(removeAt(state.floors, found.floorIndex), p.index, found.floor);
    return succeed(
      { ...state, floors },
      { type: 'floor.move', params: { id: p.id, index: found.floorIndex } },
    );
  },
});

/** Opacity of a new tracing image: the picture shows, and what is drawn stands out. */
const NEW_TRACING = { x: 0, y: 0, opacity: 0.5, visible: true, place: 'under' } as const;

export const setTracing = defineCommand({
  type: 'floor.setTracing',
  mcpName: 'set_tracing_image',
  title: 'Change tracing image',
  description:
    'Lays a picture (PNG, WebP or JPEG file) under or over a floor to draw the map after; one per floor. x, y: its upper left corner, width: its width, both in cells; the height follows from the picture. ' +
    'To fit it to the grid, measure in the picture how many pixels one of its grid cells has and where its first grid corner lies: width = picture width / pixels per cell, x = −corner x / pixels per cell (the same for y). ' +
    'A new picture starts at 0, 0 as wide as the map, with opacity 0.5, under the map. Give only what changes; path null removes the picture. ' +
    'It is never part of an export unless asked for. Compare with render_preview: tracing "over" lays it over the map, "only" shows the picture alone.',
  params: z
    .object({
      floorId: idSchema,
      path: tracingFields.path.nullable().optional(),
      x: tracingFields.x.optional(),
      y: tracingFields.y.optional(),
      width: tracingFields.width.optional(),
      opacity: tracingFields.opacity.optional(),
      visible: tracingFields.visible.optional(),
      place: tracingFields.place.optional(),
    })
    .strict(),
  filePaths: ['path'],
  example: { floorId: 'id-2', path: '/maps/crypt-scan.png', x: -0.5, y: -0.25, width: 31 },
  apply(state, p) {
    const found = findFloor(state, p.floorId);
    if (!found) return notFound(p.floorId);
    const { tracing: before, ...floor } = found.floor;
    const { floorId, path, ...change } = p;
    let next: TracingImage | undefined;
    if (path === null) {
      if (!before) return fail('no_change', 'This floor has no tracing image.');
    } else {
      const base = path === undefined ? before : { ...(before ?? newTracing(state)), path };
      if (!base)
        return fail(
          'invalid_params',
          'This floor has no tracing image yet: give path, the picture file.',
        );
      const given = Object.entries(change).filter(([, v]) => v !== undefined);
      next = { ...base, ...Object.fromEntries(given) };
      const same = Object.entries(next).every(([k, v]) => before?.[k as keyof TracingImage] === v);
      if (same) return fail('no_change', 'The tracing image already is like this.');
    }
    const floors = replaceAt(state.floors, found.floorIndex, {
      ...floor,
      ...(next && { tracing: next }),
    });
    return succeed(
      { ...state, floors },
      { type: 'floor.setTracing', params: { floorId, ...(before ?? { path: null }) } },
    );
  },
});

const newTracing = (map: { readonly widthCells: number }): Omit<TracingImage, 'path'> => ({
  ...NEW_TRACING,
  width: map.widthCells,
});
