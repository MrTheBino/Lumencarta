import { z } from 'zod';
import { OBJECT_HEIGHT_LIMITS } from '../../model/sun';
import {
  assetFields,
  assetStyleFields,
  opacitySchema,
  storedAssetColor,
} from '../../elements/asset';
import { colorAdjustSchema, gradientSchema, tintModeSchema } from '../../elements/surface-color';
import { findLayer, insertAt, isIdInUse, removeAt, replaceAt } from '../../model/queries';
import { elementSchema, idSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { isPortalElement } from '../../elements/portal';
import { defineCommand } from '../define';
import { setLayerElements } from './layer-diff';
import { fail, succeed } from '../types';

const indexSchema = z.number().int().min(0);

/** Finds an element anywhere in the map. */
function findElement(state: MapState, id: string) {
  for (const [floorIndex, floor] of state.floors.entries()) {
    for (const [layerIndex, layer] of floor.layers.entries()) {
      const elementIndex = layer.elements.findIndex((e) => e.id === id);
      const element = layer.elements[elementIndex];
      if (element) return { floorIndex, floor, layerIndex, layer, elementIndex, element };
    }
  }
  return undefined;
}

function withElements(
  state: MapState,
  layerId: string,
  change: (elements: readonly Element[]) => Element[],
): MapState | undefined {
  const found = findLayer(state, layerId);
  if (!found) return undefined;
  const layer = { ...found.layer, elements: change(found.layer.elements) };
  const floor = { ...found.floor, layers: replaceAt(found.floor.layers, found.layerIndex, layer) };
  return { ...state, floors: replaceAt(state.floors, found.floorIndex, floor) };
}

export const placeAsset = defineCommand({
  type: 'asset.place',
  mcpName: 'place_asset',
  title: 'Place asset',
  description:
    'Places an asset (an image from a DungeonDraft pack, found with search_assets) on a layer. ' +
    'x and y are the centre in map pixels (cell size × cells; with 256 px per cell, the centre of cell (2, 3) is x 640, y 896). ' +
    'rotation is in degrees clockwise, scale 1 is the authored size, mirror flips it horizontally, tint colours its colourable part, or all of an image without one ("rrggbb"); ' +
    'tintMode "multiply" then keeps its own colours visible (default "recolor": replaced); adjust changes its own colours: {"hue": −180…180, "saturation", "brightness", "contrast": −1…1}; ' +
    'every different colour of an image is a copy of its own, so give many objects three or four fixed colours, not a random one each; ' +
    'gradient instead of a tint gives every brightness a colour: [{"at": 0, "color": "rrggbb"}, …, {"at": 1, …}], 2–8 of them from dark to bright; ' +
    'shadow is "default" (the map\'s shadow style, see set_shadow_style), "none" or own values; blocksLight makes it cast light shadows by its outline; height (cells) is how long a shadow it throws in moon or sun light (default by kind, see set_sun); opacity 0–1 makes it see-through (default 1; its drop shadow fades with it). Without index the asset goes on top of the layer.',
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      ...assetFields,
      rotation: assetFields.rotation.default(0),
      scale: assetFields.scale.default(1),
      mirror: assetStyleFields.mirror.default(false),
      tint: assetStyleFields.tint.default(null),
      tintMode: tintModeSchema.optional(),
      adjust: colorAdjustSchema.nullable().optional(),
      gradient: gradientSchema.nullable().optional(),
      shadow: assetStyleFields.shadow.default('default'),
      blocksLight: z.boolean().default(false),
      height: z.number().min(OBJECT_HEIGHT_LIMITS.min).max(OBJECT_HEIGHT_LIMITS.max).optional(),
      opacity: opacitySchema.default(1),
      index: indexSchema.optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: {
    id: 'asset-1',
    layerId: 'id-4',
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 640,
    y: 896,
  },
  apply(state, p) {
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    if (p.tint !== null && p.gradient)
      return fail('invalid_params', 'Give either a tint or a gradient, not both.');
    const element = {
      id: p.id,
      kind: 'asset',
      pack: p.pack,
      path: p.path,
      x: p.x,
      y: p.y,
      rotation: p.rotation,
      scale: p.scale,
      mirror: p.mirror,
      tint: p.tint,
      ...storedAssetColor(p.tint, p.tintMode, p.adjust, p.gradient),
      shadow: p.shadow,
      ...(p.blocksLight && { blocksLight: true }),
      ...(p.height !== undefined && { height: p.height }),
      ...(p.opacity < 1 && { opacity: p.opacity }),
    };
    const next = withElements(state, p.layerId, (elements) =>
      insertAt(elements, p.index ?? elements.length, element),
    );
    if (!next)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    return succeed(next, { type: 'element.remove', params: { id: p.id } });
  },
});

export const removeElement = defineCommand({
  type: 'element.remove',
  mcpName: 'delete_element',
  title: 'Delete element',
  description:
    'Deletes an element (a placed asset, a room, a wall, a door or window, a light). Deleting a room or wall also deletes its doors and windows.',
  params: z.object({ id: idSchema }).strict(),
  example: { id: 'id-7' },
  apply(state, p) {
    const found = findElement(state, p.id);
    if (!found)
      return fail('not_found', `No element with ID "${p.id}". Use get_map_state to list elements.`);
    // Rooms and walls take their portals with them, in the same undo step (ADR-0012).
    const portals = found.layer.elements.filter(
      (e) => isPortalElement(e) && e.host.element === p.id,
    );
    if (portals.length > 0) {
      const gone = new Set([found.element, ...portals]);
      return setLayerElements(
        state,
        found.layer.id,
        found.layer.elements.filter((e) => !gone.has(e)),
      );
    }
    const next = withElements(state, found.layer.id, (elements) =>
      removeAt(elements, found.elementIndex),
    );
    if (!next) return fail('not_found', `No layer with ID "${found.layer.id}".`);
    return succeed(next, {
      type: 'element.restore',
      params: { layerId: found.layer.id, element: found.element, index: found.elementIndex },
    });
  },
});

/** Inverse of `element.remove`: puts an element back at its position in its layer. */
export const restoreElement = defineCommand({
  type: 'element.restore',
  mcpName: 'restore_element',
  title: 'Restore element',
  description: 'Internal: puts back a deleted element.',
  internal: true,
  params: z.object({ layerId: idSchema, element: elementSchema, index: indexSchema }).strict(),
  example: { layerId: 'id-4', element: { id: 'el-x', kind: 'note', text: 'kept as is' }, index: 0 },
  apply(state, p) {
    const element: Element = p.element;
    if (isIdInUse(state, element.id))
      return fail('conflict', `ID "${element.id}" is already used in this map.`);
    const next = withElements(state, p.layerId, (elements) => insertAt(elements, p.index, element));
    if (!next) return fail('not_found', `No layer with ID "${p.layerId}".`);
    return succeed(next, { type: 'element.remove', params: { id: element.id } });
  },
});
