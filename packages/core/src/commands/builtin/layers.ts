import { z } from 'zod';
import { createLayer } from '../../model/factory';
import {
  findFloor,
  findLayer,
  insertAt,
  isIdInUse,
  removeAt,
  replaceAt,
} from '../../model/queries';
import { idSchema, layerSchema, nameSchema } from '../../model/schema';
import type { Floor, Layer, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

const indexSchema = z.number().int().min(0);

const notFound = (id: string) =>
  fail('not_found', `No layer with ID "${id}". Use get_map_state to list layers.`);

function withFloor(state: MapState, floorIndex: number, floor: Floor): MapState {
  return { ...state, floors: replaceAt(state.floors, floorIndex, floor) };
}

function withLayer(
  state: MapState,
  floorIndex: number,
  floor: Floor,
  layerIndex: number,
  layer: Layer,
): MapState {
  return withFloor(state, floorIndex, {
    ...floor,
    layers: replaceAt(floor.layers, layerIndex, layer),
  });
}

export const addLayer = defineCommand({
  type: 'layer.add',
  mcpName: 'add_layer',
  title: 'Add layer',
  description:
    'Adds an empty, visible layer to a floor. Layers are ordered bottom to top; without `index` ' +
    'the layer goes on top.',
  params: z
    .object({ floorId: idSchema, id: idSchema, name: nameSchema, index: indexSchema.optional() })
    .strict(),
  generatedIds: ['id'],
  example: { floorId: 'id-2', id: 'layer-props', name: 'Props' },
  apply(state, p) {
    const found = findFloor(state, p.floorId);
    if (!found) return fail('not_found', `No floor with ID "${p.floorId}".`);
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const layers = insertAt(
      found.floor.layers,
      p.index ?? found.floor.layers.length,
      createLayer(p.id, p.name),
    );
    return succeed(withFloor(state, found.floorIndex, { ...found.floor, layers }), {
      type: 'layer.remove',
      params: { id: p.id },
    });
  },
});

export const removeLayer = defineCommand({
  type: 'layer.remove',
  mcpName: 'remove_layer',
  title: 'Remove layer',
  description:
    'Removes a layer with all its elements. The last layer of a floor cannot be removed.',
  params: z.object({ id: idSchema }).strict(),
  example: { id: 'id-3' },
  apply(state, p) {
    const found = findLayer(state, p.id);
    if (!found) return notFound(p.id);
    if (found.floor.layers.length === 1) {
      return fail(
        'conflict',
        `Floor "${found.floor.name}" needs at least one layer; its last layer cannot be removed.`,
      );
    }
    const floor = { ...found.floor, layers: removeAt(found.floor.layers, found.layerIndex) };
    return succeed(withFloor(state, found.floorIndex, floor), {
      type: 'layer.restore',
      params: { floorId: found.floor.id, layer: found.layer, index: found.layerIndex },
    });
  },
});

/** Inverse of `layer.remove`: puts a removed layer back, with its elements. */
export const restoreLayer = defineCommand({
  type: 'layer.restore',
  mcpName: 'restore_layer',
  title: 'Restore layer',
  description: 'Internal: puts back a removed layer with all its elements.',
  internal: true,
  params: z.object({ floorId: idSchema, layer: layerSchema, index: indexSchema }).strict(),
  example: {
    floorId: 'id-2',
    layer: { id: 'layer-x', name: 'Doors', visible: true, elements: [] },
    index: 0,
  },
  apply(state, p) {
    const found = findFloor(state, p.floorId);
    if (!found) return fail('not_found', `No floor with ID "${p.floorId}".`);
    const layer: Layer = p.layer;
    const taken = [layer.id, ...layer.elements.map((e) => e.id)].find((id) => isIdInUse(state, id));
    if (taken !== undefined) return fail('conflict', `ID "${taken}" is already used in this map.`);
    const floor = { ...found.floor, layers: insertAt(found.floor.layers, p.index, layer) };
    return succeed(withFloor(state, found.floorIndex, floor), {
      type: 'layer.remove',
      params: { id: layer.id },
    });
  },
});

export const renameLayer = defineCommand({
  type: 'layer.rename',
  mcpName: 'rename_layer',
  title: 'Rename layer',
  description: 'Renames a layer.',
  params: z.object({ id: idSchema, name: nameSchema }).strict(),
  example: { id: 'id-3', name: 'Floor tiles' },
  apply(state, p) {
    const found = findLayer(state, p.id);
    if (!found) return notFound(p.id);
    return succeed(
      withLayer(state, found.floorIndex, found.floor, found.layerIndex, {
        ...found.layer,
        name: p.name,
      }),
      { type: 'layer.rename', params: { id: p.id, name: found.layer.name } },
    );
  },
});

export const moveLayer = defineCommand({
  type: 'layer.move',
  mcpName: 'move_layer',
  title: 'Move layer',
  description: 'Moves a layer to a new position within its floor (0 = bottom).',
  params: z.object({ id: idSchema, index: indexSchema }).strict(),
  example: { id: 'id-3', index: 1 },
  apply(state, p) {
    const found = findLayer(state, p.id);
    if (!found) return notFound(p.id);
    const count = found.floor.layers.length;
    if (p.index >= count) {
      return fail(
        'invalid_params',
        `Index ${p.index} is out of range; floor "${found.floor.name}" has ${count} layer(s) (0–${count - 1}).`,
      );
    }
    const layers = insertAt(removeAt(found.floor.layers, found.layerIndex), p.index, found.layer);
    return succeed(withFloor(state, found.floorIndex, { ...found.floor, layers }), {
      type: 'layer.move',
      params: { id: p.id, index: found.layerIndex },
    });
  },
});

export const setLayerLocked = defineCommand({
  type: 'layer.setLocked',
  mcpName: 'set_layer_lock',
  title: 'Lock or unlock layer',
  description:
    'Locks or unlocks a layer. A locked layer cannot be changed by hand in the editor (its elements cannot be selected and tools do not draw on it); ' +
    'commands like these MCP tools still change it, so respect the lock unless the user asks otherwise. get_map_state shows "locked": true on locked layers.',
  params: z.object({ id: idSchema, locked: z.boolean() }).strict(),
  example: { id: 'id-3', locked: true },
  apply(state, p) {
    const found = findLayer(state, p.id);
    if (!found) return notFound(p.id);
    const { locked, ...rest } = found.layer;
    const layer: Layer = p.locked ? { ...rest, locked: true } : rest;
    return succeed(withLayer(state, found.floorIndex, found.floor, found.layerIndex, layer), {
      type: 'layer.setLocked',
      params: { id: p.id, locked: locked === true },
    });
  },
});

export const setLayerVisible = defineCommand({
  type: 'layer.setVisible',
  mcpName: 'set_layer_visibility',
  title: 'Show or hide layer',
  description: 'Shows or hides a layer.',
  params: z.object({ id: idSchema, visible: z.boolean() }).strict(),
  example: { id: 'id-3', visible: false },
  apply(state, p) {
    const found = findLayer(state, p.id);
    if (!found) return notFound(p.id);
    return succeed(
      withLayer(state, found.floorIndex, found.floor, found.layerIndex, {
        ...found.layer,
        visible: p.visible,
      }),
      { type: 'layer.setVisible', params: { id: p.id, visible: found.layer.visible } },
    );
  },
});
