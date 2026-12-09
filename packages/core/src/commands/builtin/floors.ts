import { z } from 'zod';
import { createFloor, createLayer } from '../../model/factory';
import { findFloor, insertAt, isIdInUse, removeAt, replaceAt } from '../../model/queries';
import { floorSchema, idSchema, nameSchema } from '../../model/schema';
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
