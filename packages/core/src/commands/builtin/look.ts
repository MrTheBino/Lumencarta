/** Phase 13 (ADR-0021): the map's look – colour grading, vignette, glow. */
import { z } from 'zod';
import {
  LOOK_PRESET_NAMES,
  LOOK_PRESETS,
  NEUTRAL_LOOK,
  lookSchema,
  lookValues,
  presetOf,
  type Look,
} from '../../model/look';
import { colorSchema } from '../../model/color';
import type { MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

const unit = z.number().min(0).max(1);
const tone = z.object({ color: colorSchema.optional(), strength: unit.optional() }).strict();

/** The map with this look (absent when it is neutral). */
function withLook(state: MapState, look: Look | null): MapState {
  const rest = Object.fromEntries(Object.entries(state).filter(([key]) => key !== 'look')) as Omit<
    MapState,
    'look'
  >;
  return look ? { ...rest, look } : rest;
}

export const setLook = defineCommand({
  type: 'map.setLook',
  mcpName: 'set_look',
  title: 'Change look',
  description:
    'Sets the mood of the whole map, baked into its image (one undo step): colour grading, darker edges and the glow of lights. ' +
    `preset: ${LOOK_PRESET_NAMES.map((n) => `"${n}"`).join(', ')} ("gloom": cool dark surroundings, warm lights, strong vignette; "none" removes the look). ` +
    'Single values change the current look (or the preset given with them): exposure (stops, −2 … 2), contrast and saturation (1 = unchanged, 0 … 2), ' +
    'shadows and highlights ({color "rrggbb", strength 0 … 1}: colour laid into the darks and the lights), balance (−1 … 1: where darks end), ' +
    "vignette ({strength, size, softness}, 0 … 1), glow ({strength 0 … 2, size in cells}: halo around lights; each light's own glow is set with update_lights).",
  params: z
    .object({
      preset: z.enum(LOOK_PRESET_NAMES as [string, ...string[]]).optional(),
      exposure: z.number().min(-2).max(2).optional(),
      contrast: z.number().min(0).max(2).optional(),
      saturation: z.number().min(0).max(2).optional(),
      shadows: tone.optional(),
      highlights: tone.optional(),
      balance: z.number().min(-1).max(1).optional(),
      vignette: z
        .object({ strength: unit.optional(), size: unit.optional(), softness: unit.optional() })
        .strict()
        .optional(),
      glow: z
        .object({
          strength: z.number().min(0).max(2).optional(),
          size: z.number().min(0).max(10).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
  example: { preset: 'gloom', vignette: { strength: 0.4 } },
  apply(state, p) {
    const { preset, ...changes } = p;
    const base =
      preset !== undefined
        ? LOOK_PRESETS[preset as keyof typeof LOOK_PRESETS]
        : state.look
          ? lookValues(state.look)
          : NEUTRAL_LOOK;
    const merged = lookValues({
      ...base,
      ...(changes.exposure !== undefined && { exposure: changes.exposure }),
      ...(changes.contrast !== undefined && { contrast: changes.contrast }),
      ...(changes.saturation !== undefined && { saturation: changes.saturation }),
      ...(changes.balance !== undefined && { balance: changes.balance }),
      shadows: { ...base.shadows, ...defined(changes.shadows) },
      highlights: { ...base.highlights, ...defined(changes.highlights) },
      vignette: { ...base.vignette, ...defined(changes.vignette) },
      glow: { ...base.glow, ...defined(changes.glow) },
    });
    const name = presetOf(merged);
    const look: Look | null = name === 'none' ? null : { ...(name && { preset: name }), ...merged };
    const next = withLook(state, look);
    if (JSON.stringify(next.look) === JSON.stringify(state.look))
      return fail('no_change', 'Nothing changed: the map already has this look.');
    return succeed(next, { type: 'map.restoreLook', params: { look: state.look ?? null } });
  },
});

/** The fields that are given (zod leaves left-out fields undefined). */
function defined<T extends object>(
  o: T | undefined,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  if (!o) return {};
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** Inverse of `map.setLook`: puts back a look exactly (or none). */
export const restoreLook = defineCommand({
  type: 'map.restoreLook',
  mcpName: 'restore_look',
  title: 'Change look',
  description: "Internal: puts back the map's look exactly as it was.",
  internal: true,
  params: z.object({ look: lookSchema.nullable() }).strict(),
  example: { look: null },
  apply(state, p) {
    return succeed(withLook(state, p.look), {
      type: 'map.restoreLook',
      params: { look: state.look ?? null },
    });
  },
});
