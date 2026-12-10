/** Phase 15 (ADR-0023): moon or sun light from one direction with long shadows. */
import { z } from 'zod';
import { colorSchema } from '../../model/color';
import { SUN_PRESET_NAMES, SUN_PRESETS, sunSchema, type Sun } from '../../model/sun';
import type { Lighting, MapState } from '../../model/types';
import { defineCommand } from '../define';
import { fail, succeed } from '../types';

/** The map with this ambient light and sun (the sun absent when null). */
function withSun(state: MapState, ambient: string, sun: Sun | null): MapState {
  const rest = Object.fromEntries(
    Object.entries(state.lighting).filter(([key]) => key !== 'sun'),
  ) as Omit<Lighting, 'sun'>;
  const lighting: Lighting = sun ? { ...rest, ambient, sun } : { ...rest, ambient };
  return { ...state, lighting };
}

export const setSun = defineCommand({
  type: 'map.setSun',
  mcpName: 'set_sun',
  title: 'Change moon or sun light',
  description:
    'Lights the whole map by the moon or the sun from one direction, with long shadows of walls and objects baked into the image (one undo step). ' +
    `preset: ${SUN_PRESET_NAMES.map((n) => `"${n}"`).join(' or ')} sets the light and a matching ambient light together ("moon": cold, low, dark night; "sun": warm, high). ` +
    'Single values change the current light (or the preset given with them): direction (where the shadows fall, degrees clockwise from +x; 45 = towards the lower right), ' +
    'elevation (5 … 85 degrees above the horizon; low gives long shadows: an object 1 cell high throws 1 ÷ tan(elevation) cells), color "rrggbb", intensity (0 … 2), ' +
    'softness (blur of the shadow edges in cells). enabled false switches it off and keeps the values. Walls are as high as the story height; ' +
    'objects have a height in cells (update_assets height; default by kind: trees 4, tables 0.75, rugs 0). Windows and open doors let the light through.',
  params: z
    .object({
      preset: z.enum(SUN_PRESET_NAMES).optional(),
      enabled: z.boolean().optional(),
      direction: z.number().min(-360).max(360).optional(),
      elevation: z.number().min(5).max(85).optional(),
      color: colorSchema.optional(),
      intensity: z.number().min(0).max(2).optional(),
      softness: z.number().min(0).max(2).optional(),
    })
    .strict(),
  example: { preset: 'moon', direction: 120 },
  apply(state, p) {
    const { preset, ...changes } = p;
    const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    const from = preset !== undefined ? SUN_PRESETS[preset] : undefined;
    const base: Sun = from?.sun ?? state.lighting.sun ?? { ...SUN_PRESETS.moon.sun };
    // Setting values without a sun, or with a preset, switches it on.
    const enabled = from || !state.lighting.sun ? true : base.enabled;
    const sun: Sun = { ...base, enabled, ...given };
    const ambient = from?.ambient ?? state.lighting.ambient;
    const next = withSun(state, ambient, sun);
    if (JSON.stringify(next.lighting) === JSON.stringify(state.lighting))
      return fail('no_change', 'Nothing changed: the moon or sun light already looks like this.');
    return succeed(next, {
      type: 'map.restoreSun',
      params: { ambient: state.lighting.ambient, sun: state.lighting.sun ?? null },
    });
  },
});

/** Inverse of `map.setSun`: puts back the ambient light and the sun exactly (or no sun). */
export const restoreSun = defineCommand({
  type: 'map.restoreSun',
  mcpName: 'restore_sun',
  title: 'Change moon or sun light',
  description: "Internal: puts back the map's ambient light and moon or sun light exactly.",
  internal: true,
  params: z.object({ ambient: colorSchema, sun: sunSchema.nullable() }).strict(),
  example: { ambient: 'ffffff', sun: null },
  apply(state, p) {
    return succeed(withSun(state, p.ambient, p.sun), {
      type: 'map.restoreSun',
      params: { ambient: state.lighting.ambient, sun: state.lighting.sun ?? null },
    });
  },
});
