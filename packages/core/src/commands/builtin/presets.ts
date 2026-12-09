import { z } from 'zod';
import { isLightElement } from '../../elements/light';
import { isPortalElement } from '../../elements/portal';
import { isRoomElement, isWallElement } from '../../elements/structure';
import { findLayer } from '../../model/queries';
import { elementSchema, idSchema, lightingSchema } from '../../model/schema';
import type { Element, MapState } from '../../model/types';
import { STYLE_PRESETS, findStylePreset } from '../../styles/presets';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';
import { layerPatch, patchLayers } from './patch';

const patchSchema = z
  .object({
    layerId: idSchema,
    remove: z.array(idSchema),
    insert: z.array(z.object({ index: z.number().int().min(0), element: elementSchema }).strict()),
  })
  .strict();

/** Internal: applies layer patches and sets the lighting (the inverse of `style.apply`). */
export const restoreStyle = defineCommand({
  type: 'style.restore',
  mcpName: 'restore_style',
  title: 'Change style',
  description: 'Internal: layer patches plus the map lighting.',
  internal: true,
  params: z.object({ patches: z.array(patchSchema), lighting: lightingSchema }).strict(),
  example: { patches: [], lighting: { ambient: 'ffffff', baked: true, foundry: 'vision' } },
  apply(state, p) {
    const outcome = patchLayers(state, p.patches);
    if (!outcome.ok) return outcome;
    const inverse = outcome.inverse.params as { patches: unknown[] };
    return succeed(
      { ...outcome.state, lighting: p.lighting },
      { type: 'style.restore', params: { patches: inverse.patches, lighting: state.lighting } },
    );
  },
});

export const applyStyle = defineCommand({
  type: 'style.apply',
  mcpName: 'apply_style',
  title: 'Apply style',
  description:
    `Gives a layer the look of a style preset in one undo step: ${STYLE_PRESETS.map((s) => `"${s.id}" (${s.description})`).join(', ')}. ` +
    "Every room gets the style's wall and floor, free walls its wall, doors and windows its textures, lights its colour; " +
    'with lighting (default true) the map gets its ambient light. list_styles shows the presets with objects from the loaded packs that fit; ' +
    'place them with place_asset or scatter_assets. New lights in the style: add_light with the colour and range list_styles gives.',
  params: z
    .object({
      style: z.enum(STYLE_PRESETS.map((s) => s.id) as [string, ...string[]]),
      layerId: idSchema,
      lighting: z.boolean().default(true),
    })
    .strict(),
  example: { style: 'crypt', layerId: 'id-3' },
  apply(state, p) {
    const preset = findStylePreset(p.style);
    const found = findLayer(state, p.layerId);
    if (!preset || !found)
      return fail(
        'not_found',
        `No layer with ID "${p.layerId}". Use get_map_state to list layers.`,
      );
    const restyled = found.layer.elements.map((e): Element => {
      if (isRoomElement(e)) return { ...e, wall: preset.wall, floor: preset.floor };
      if (isWallElement(e)) return { ...e, wall: preset.wall };
      if (isPortalElement(e))
        return { ...e, texture: e.portal === 'window' ? preset.window : preset.door };
      if (isLightElement(e)) return { ...e, color: preset.light.color };
      return e;
    });
    // Unchanged elements keep their object (the patch only touches what changed).
    const next = restyled.map((e, i) => {
      const before = found.layer.elements[i];
      return before && JSON.stringify(before) === JSON.stringify(e) ? before : e;
    });
    const lighting = p.lighting ? { ...state.lighting, ambient: preset.ambient } : state.lighting;
    const sameLayer = next.every((e, k) => e === found.layer.elements[k]);
    if (sameLayer && lighting.ambient === state.lighting.ambient)
      return fail(
        'no_change',
        `Nothing changed: the layer already has the "${preset.title}" style.`,
      );
    const patched = patchLayers(state, [layerPatch(found.layer.elements, p.layerId, next)]);
    if (!patched.ok) return patched;
    const inverse = patched.inverse.params as { patches: unknown[] };
    const after: MapState = { ...patched.state, lighting };
    return succeed(after, {
      type: 'style.restore',
      params: { patches: inverse.patches, lighting: state.lighting },
    });
  },
});
