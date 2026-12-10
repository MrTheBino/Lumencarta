import { z } from 'zod';
import {
  DEFAULT_LIGHT,
  isLightElement,
  lightFields,
  lightGlowSchema,
  type LightElement,
} from '../../elements/light';
import { findLayer, isIdInUse } from '../../model/queries';
import { idSchema, lightingSchema } from '../../model/schema';
import type { Element, Lighting } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';
import { layerPatch, patchLayers } from './patch';
import { setLayerElements } from './layer-diff';

export const addLight = defineCommand({
  type: 'light.add',
  mcpName: 'add_light',
  title: 'Add light',
  description:
    'Adds a light on a layer. x and y are its centre in map pixels (with 256 px per cell, the centre of cell (2, 3) is x 640, y 896). ' +
    'range is the radius in cells (default 5), intensity scales the light (default 1; 2 is twice as bright), color is "rrggbb" (default warm white "ffe6b4"). ' +
    'texture is the light\'s shape: {"builtin": "light-soft"} (default, fades linearly to the edge) or a pack light texture {"pack": id, "path": "textures/lights/…"}; ' +
    'it covers 2 × range cells, rotated by rotation (degrees clockwise). shadows: walls, closed doors and light-blocking objects stop it (default true; windows let it through). ' +
    'bake: part of the baked map image (default true); export: written to dd2vtt for Foundry (default true). ' +
    "glow: how strongly it glows with the map's glow (set_look; 0 none, 1 normal, 2 twice). The ambient light is set with set_lighting.",
  params: z
    .object({
      id: idSchema,
      layerId: idSchema,
      x: lightFields.x,
      y: lightFields.y,
      range: lightFields.range.default(DEFAULT_LIGHT.range),
      intensity: lightFields.intensity.default(DEFAULT_LIGHT.intensity),
      color: lightFields.color.default(DEFAULT_LIGHT.color),
      texture: lightFields.texture.default(DEFAULT_LIGHT.texture),
      rotation: lightFields.rotation.default(DEFAULT_LIGHT.rotation),
      shadows: lightFields.shadows.default(DEFAULT_LIGHT.shadows),
      bake: lightFields.bake.default(DEFAULT_LIGHT.bake),
      export: lightFields.export.default(DEFAULT_LIGHT.export),
      glow: lightGlowSchema.optional(),
    })
    .strict(),
  generatedIds: ['id'],
  example: { id: 'light-1', layerId: 'id-3', x: 1024, y: 896, range: 4, color: 'ffb060' },
  apply(state, p) {
    const found = findLayer(state, p.layerId);
    if (!found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    if (isIdInUse(state, p.id))
      return fail('conflict', `ID "${p.id}" is already used in this map.`);
    const { layerId, glow, ...fields } = p;
    const light: LightElement = {
      ...fields,
      kind: 'light',
      ...(glow !== undefined && { glow }),
    };
    return setLayerElements(state, layerId, [...found.layer.elements, light]);
  },
});

const lightChangeSchema = z
  .object({
    id: idSchema,
    x: lightFields.x.optional(),
    y: lightFields.y.optional(),
    /** Added to x and y (for moving several lights together). */
    dx: z.number().optional(),
    dy: z.number().optional(),
    range: lightFields.range.optional(),
    intensity: lightFields.intensity.optional(),
    color: lightFields.color.optional(),
    texture: lightFields.texture.optional(),
    rotation: lightFields.rotation.optional(),
    shadows: lightFields.shadows.optional(),
    bake: lightFields.bake.optional(),
    export: lightFields.export.optional(),
    glow: lightGlowSchema.optional(),
  })
  .strict();

export const updateLights = defineCommand({
  type: 'light.update',
  mcpName: 'update_lights',
  title: 'Change lights',
  description:
    'Changes one or several lights in one undo step: position (x, y in map pixels, or dx, dy to move by), range (cells), intensity, color ("rrggbb"), ' +
    'texture, rotation, shadows, bake, export, glow (as in add_light). Leave out what stays the same. Delete a light with delete_element.',
  params: z.object({ lights: z.array(lightChangeSchema).min(1) }).strict(),
  example: { lights: [{ id: 'id-15', intensity: 1.5, color: 'ff9040' }] },
  apply(state, p) {
    const byId = new Map(p.lights.map((l) => [l.id, l]));
    if (byId.size !== p.lights.length)
      return fail('invalid_params', 'Each light may appear only once.');
    const found = new Set<string>();
    const patches = [];
    for (const floor of state.floors)
      for (const layer of floor.layers) {
        if (!layer.elements.some((e) => byId.has(e.id))) continue;
        const next = layer.elements.map((e): Element => {
          const c = byId.get(e.id);
          if (!c) return e;
          if (!isLightElement(e)) return e;
          found.add(e.id);
          const { id, dx, dy, ...rest } = c;
          const changes = Object.fromEntries(
            Object.entries(rest).filter(([, v]) => v !== undefined),
          );
          const light: LightElement = { ...e, ...changes, id };
          return { ...light, x: light.x + (dx ?? 0), y: light.y + (dy ?? 0) };
        });
        patches.push(layerPatch(layer.elements, layer.id, next));
      }
    for (const l of p.lights)
      if (!found.has(l.id))
        return fail('not_found', `No light with ID "${l.id}". Use get_map_state to list elements.`);
    const outcome = patchLayers(state, patches);
    if (outcome.ok && JSON.stringify(outcome.state) === JSON.stringify(state))
      return fail('no_change', 'Nothing changed: the lights already look like this.');
    return outcome;
  },
});

export const setLighting = defineCommand({
  type: 'map.setLighting',
  mcpName: 'set_lighting',
  title: 'Change lighting',
  description:
    'Changes the lighting of the whole map (one undo step). ambient: the light everything starts from, "rrggbb" ("ffffff" leaves the map as drawn, ' +
    '"4d4d4d" is night at 30 %); lights add to it. baked: whether the light is baked into the map image. foundry: how lights go to Foundry, ' +
    '"vision" (weak vision light, the default, so the baked light is not doubled) or "full". Leave out what stays the same. Moon or sun light is set with set_sun.',
  params: lightingSchema.omit({ sun: true }).partial().strict(),
  example: { ambient: '4d4d4d' },
  apply(state, p) {
    const lighting: Lighting = {
      ...state.lighting,
      ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)),
    };
    if (JSON.stringify(lighting) === JSON.stringify(state.lighting))
      return fail('no_change', 'Nothing changed: the lighting already looks like this.');
    const { ambient, baked, foundry } = state.lighting;
    return succeed(
      { ...state, lighting },
      { type: 'map.setLighting', params: { ambient, baked, foundry } },
    );
  },
});
