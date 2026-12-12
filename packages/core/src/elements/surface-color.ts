import { z } from 'zod';
import { colorSchema } from '../model/color';

/** Changes of an image's own colours (phase 17); every value is 0 when absent. */
export const colorAdjustSchema = z
  .object({
    /** Turns the hue, degrees. */
    hue: z.number().min(-180).max(180).optional(),
    /** −1 grey, 0 unchanged, 1 twice as strong. */
    saturation: z.number().min(-1).max(1).optional(),
    /** −1 black, 0 unchanged, 1 white. */
    brightness: z.number().min(-1).max(1).optional(),
    /** −1 flat grey, 0 unchanged, 1 strongest. */
    contrast: z.number().min(-1).max(1).optional(),
  })
  .strict();
export type ColorAdjust = z.infer<typeof colorAdjustSchema>;

/**
 * How a tint works on an image without a colourable part (Q-154): `recolor` replaces its colours
 * (its red channel × the tint, as objects always did), `multiply` keeps them visible.
 */
export const tintModeSchema = z.enum(['recolor', 'multiply']);
export type TintMode = z.infer<typeof tintModeSchema>;

/**
 * The colours a texture is drawn with: first `adjust`, then `tint`. On an image with a colourable
 * part the tint takes that part and `adjust` the rest.
 */
export interface SurfaceColor {
  readonly tint?: string | undefined;
  readonly tintMode?: TintMode | undefined;
  readonly adjust?: ColorAdjust | undefined;
}

export const surfaceColorSchema = z
  .object({
    tint: colorSchema.optional(),
    tintMode: tintModeSchema.optional(),
    adjust: colorAdjustSchema.optional(),
  })
  .strict();

/** How commands explain the parameter. */
export const COLOR_TEXT =
  'the colours the texture is drawn with: {"tint": "rrggbb", "tintMode": "multiply" (default; its own colours stay visible) or "recolor" (they are replaced), ' +
  '"adjust": {"hue": −180…180 degrees, "saturation", "brightness", "contrast": −1…1}}; every part is optional; null: as the texture is. On a texture with a colourable part the tint takes that part only.';

/** `adjust` without its zeros, or undefined when nothing is left (the form maps store). */
export function cleanAdjust(adjust: ColorAdjust | null | undefined): ColorAdjust | undefined {
  const entries = Object.entries(adjust ?? {}).filter(([, v]) => v !== 0);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/**
 * The stored form of a colour: no zeros, no default mode (`fallback`) and no mode without a tint;
 * undefined when the texture is drawn as it is. Equal looks are equal values.
 */
export function cleanSurfaceColor(
  color: SurfaceColor | null | undefined,
  fallback: TintMode = 'multiply',
): SurfaceColor | undefined {
  if (!color) return undefined;
  const adjust = cleanAdjust(color.adjust);
  const mode = color.tintMode ?? fallback;
  if (color.tint === undefined && !adjust) return undefined;
  return {
    ...(color.tint !== undefined && { tint: color.tint }),
    ...(color.tint !== undefined && mode !== fallback && { tintMode: mode }),
    ...(adjust && { adjust }),
  };
}
