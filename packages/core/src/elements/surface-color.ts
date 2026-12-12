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

export const GRADIENT_LIMITS = { minStops: 2, maxStops: 8 } as const;

/** One colour of a gradient and the brightness it stands for: 0 the darkest, 1 the brightest. */
export const gradientStopSchema = z
  .object({ at: z.number().min(0).max(1), color: colorSchema })
  .strict();
export type GradientStop = z.infer<typeof gradientStopSchema>;

/** A colour gradient (phase 18): what each brightness of an image becomes. */
export const gradientSchema = z
  .array(gradientStopSchema)
  .min(GRADIENT_LIMITS.minStops, 'A gradient needs at least 2 colours')
  .max(GRADIENT_LIMITS.maxStops, 'A gradient has at most 8 colours')
  .refine((stops) => new Set(stops.map((s) => s.at)).size === stops.length, {
    error: 'Each colour of a gradient needs a position of its own.',
  })
  .readonly();
export type Gradient = z.infer<typeof gradientSchema>;

/** The stops from dark to bright, as maps store them. */
export function sortedGradient(stops: Gradient): GradientStop[] {
  return [...stops].sort((a, b) => a.at - b.at);
}

/**
 * The colour (0–255 channels) a sorted gradient gives a brightness (0–1): exact at the stops, linear
 * between two of them, and the outer colours beyond the first and the last.
 */
export function gradientColor(stops: Gradient, brightness: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  gradientReader(stops)(brightness, out);
  return out;
}

/**
 * `gradientColor` for many pixels: the stops are read once, and each call writes its colour into
 * `out` instead of making a new array.
 */
export function gradientReader(
  stops: Gradient,
): (brightness: number, out: [number, number, number]) => void {
  const at = stops.map((s) => s.at);
  const rgb = stops.flatMap((s) => [0, 2, 4].map((i) => parseInt(s.color.slice(i, i + 2), 16)));
  const channel = (stop: number, k: number) => rgb[stop * 3 + k] ?? 0;
  const last = stops.length - 1;
  return (brightness, out) => {
    let k = 0;
    while (k < last && (at[k] ?? 0) < brightness) k++;
    // Between the stops k − 1 and k; the outer colours beyond the first and the last.
    const from = at[k - 1] ?? 0;
    const to = at[k] ?? 0;
    const t = k > 0 && to >= brightness && to > from ? (brightness - from) / (to - from) : 1;
    for (let i = 0; i < 3; i++) {
      const b = channel(k, i);
      const a = k > 0 ? channel(k - 1, i) : b;
      out[i] = t >= 1 ? b : a + (b - a) * t;
    }
  };
}

/**
 * The colours a texture is drawn with: first `adjust`, then `tint` or `gradient`. On an image with a
 * colourable part the tint or gradient takes that part and `adjust` the rest.
 */
export interface SurfaceColor {
  readonly tint?: string | undefined;
  readonly tintMode?: TintMode | undefined;
  readonly adjust?: ColorAdjust | undefined;
  /** Instead of a tint: a colour for every brightness. */
  readonly gradient?: Gradient | undefined;
}

export const surfaceColorSchema = z
  .object({
    tint: colorSchema.optional(),
    tintMode: tintModeSchema.optional(),
    adjust: colorAdjustSchema.optional(),
    gradient: gradientSchema.optional(),
  })
  .strict()
  .refine((c) => c.tint === undefined || c.gradient === undefined, {
    error: 'Give either a tint or a gradient, not both.',
  });

/** How commands explain the parameter. */
export const COLOR_TEXT =
  'the colours the texture is drawn with: {"tint": "rrggbb", "tintMode": "multiply" (default; its own colours stay visible) or "recolor" (they are replaced), ' +
  '"adjust": {"hue": −180…180 degrees, "saturation", "brightness", "contrast": −1…1}, ' +
  '"gradient": [{"at": 0, "color": "rrggbb"}, …] instead of a tint: 2–8 colours by brightness, from 0 (the darkest) to 1 (the brightest)}; every part is optional; null: as the texture is. On a texture with a colourable part the tint or gradient takes that part only.';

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
  if (color.gradient)
    return { gradient: sortedGradient(color.gradient), ...(adjust && { adjust }) };
  const mode = color.tintMode ?? fallback;
  if (color.tint === undefined && !adjust) return undefined;
  return {
    ...(color.tint !== undefined && { tint: color.tint }),
    ...(color.tint !== undefined && mode !== fallback && { tintMode: mode }),
    ...(adjust && { adjust }),
  };
}
