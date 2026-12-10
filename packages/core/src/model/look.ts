/**
 * The map's look (ADR-0021): colour grading, vignette and glow, baked into the map image.
 * `gradeColor` is the one definition of the grading; the renderer's shader follows it.
 */
import { z } from 'zod';
import { colorSchema } from './color';

const unit = z.number().min(0).max(1);
const toneSchema = z.object({ color: colorSchema, strength: unit }).strict();

export const lookSchema = z
  .object({
    /** Name of the preset the values match (shown in the UI); absent: own values. */
    preset: z.string().min(1).max(40).optional(),
    /** Brightness in stops (×2 per stop). */
    exposure: z.number().min(-2).max(2),
    /** 1 = unchanged; more pulls darks and lights apart around mid grey. */
    contrast: z.number().min(0).max(2),
    /** Of the darks and mid tones, fading out towards the lights: 1 = unchanged, 0 = grey. */
    saturation: z.number().min(0).max(2),
    /** Colour laid into the darks (split toning). */
    shadows: toneSchema,
    /** Colour laid into the lights. */
    highlights: toneSchema,
    /** Where darks end and lights begin: −1 (more counts as light) … 1 (more counts as dark). */
    balance: z.number().min(-1).max(1),
    /** Darker edges: strength, where the darkening starts (0 centre … 1 corner), softness. */
    vignette: z.object({ strength: unit, size: unit, softness: unit }).strict(),
    /** Halo around lights: strength and radius in cells (0 = off). */
    glow: z
      .object({ strength: z.number().min(0).max(2), size: z.number().min(0).max(10) })
      .strict(),
  })
  .strict();

export type Look = z.infer<typeof lookSchema>;
type Values = Omit<Look, 'preset'>;

/** Grading that changes nothing. */
export const NEUTRAL_LOOK: Values = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  shadows: { color: '808080', strength: 0 },
  highlights: { color: '808080', strength: 0 },
  balance: 0,
  vignette: { strength: 0, size: 0.5, softness: 0.5 },
  glow: { strength: 0, size: 1 },
};

/**
 * Presets (values chosen on screenshots with the maintainer). "none" is the neutral look; choosing
 * it removes the look from the map.
 */
export const LOOK_PRESETS = {
  none: NEUTRAL_LOOK,
  // Chosen by the maintainer on screenshots (2026-12-10, variant C).
  gloom: {
    exposure: 0,
    contrast: 1.15,
    saturation: 0.75,
    shadows: { color: '5a6a8c', strength: 0.5 },
    highlights: { color: 'ffb060', strength: 0.4 },
    balance: 0.1,
    vignette: { strength: 0.45, size: 0.5, softness: 0.5 },
    glow: { strength: 0.7, size: 1 },
  },
  night: {
    exposure: -0.4,
    contrast: 1.1,
    saturation: 0.6,
    shadows: { color: '4a5f99', strength: 0.7 },
    highlights: { color: 'ffd090', strength: 0.2 },
    balance: 0,
    vignette: { strength: 0.4, size: 0.5, softness: 0.5 },
    glow: { strength: 0.6, size: 1 },
  },
  warm: {
    exposure: 0,
    contrast: 1.1,
    saturation: 1.1,
    shadows: { color: '6b4a3a', strength: 0.3 },
    highlights: { color: 'ffc070', strength: 0.35 },
    balance: 0,
    vignette: { strength: 0.25, size: 0.6, softness: 0.5 },
    glow: { strength: 0.5, size: 0.8 },
  },
  day: {
    exposure: 0.1,
    contrast: 1.05,
    saturation: 1.05,
    shadows: { color: '506080', strength: 0.15 },
    highlights: { color: 'fff0d0', strength: 0.15 },
    balance: 0,
    vignette: { strength: 0.1, size: 0.7, softness: 0.5 },
    glow: { strength: 0, size: 1 },
  },
} as const satisfies Record<string, Values>;

export type LookPreset = keyof typeof LOOK_PRESETS;
export const LOOK_PRESET_NAMES = Object.keys(LOOK_PRESETS) as LookPreset[];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The preset these values are, if any. */
export function presetOf(values: Values): LookPreset | undefined {
  return LOOK_PRESET_NAMES.find((name) => same(LOOK_PRESETS[name], values));
}

/** The values of a look without its preset name, keys in schema order (for comparing). */
export function lookValues(look: Look | Values): Values {
  return {
    exposure: look.exposure,
    contrast: look.contrast,
    saturation: look.saturation,
    shadows: { color: look.shadows.color, strength: look.shadows.strength },
    highlights: { color: look.highlights.color, strength: look.highlights.strength },
    balance: look.balance,
    vignette: {
      strength: look.vignette.strength,
      size: look.vignette.size,
      softness: look.vignette.softness,
    },
    glow: { strength: look.glow.strength, size: look.glow.size },
  };
}

export type Rgb = readonly [number, number, number];

/** `rrggbb` as RGB in 0…1. */
export function hexRgb(hex: string): Rgb {
  const n = Number.parseInt(hex, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
function smoothstep(a: number, b: number, x: number): number {
  if (b <= a) return x < a ? 0 : 1;
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/**
 * Grades one colour (RGB 0…1, straight alpha) of the pixel at `position`, given relative to the
 * map: (0, 0) top left, (1, 1) bottom right; `aspect` is width ÷ height of the map. The steps, in
 * order: exposure, contrast around mid grey, saturation against Rec. 709 luma (full in the darks
 * and mid tones, fading out from the split towards white, so lights keep their colour), split toning
 * (each tone multiplies the colour by its hue at equal luma, weighted towards the darks or lights,
 * split at `balance`), vignette by the distance from the centre relative to the half diagonal,
 * clamp. The shader in `packages/render` does the same.
 */
export function gradeColor(
  color: Rgb,
  look: Values,
  position: { readonly x: number; readonly y: number },
  aspect: number,
): Rgb {
  const e = 2 ** look.exposure;
  let c: [number, number, number] = [color[0] * e, color[1] * e, color[2] * e];
  c = [
    (c[0] - 0.5) * look.contrast + 0.5,
    (c[1] - 0.5) * look.contrast + 0.5,
    (c[2] - 0.5) * look.contrast + 0.5,
  ];
  const pivot = Math.min(0.95, Math.max(0.05, 0.5 + look.balance * 0.4));
  const l = luma(c);
  const s = 1 + (look.saturation - 1) * (1 - smoothstep(pivot, 1, clamp01(l)));
  c = [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s];
  const lum = clamp01(luma(c));
  const tone = (t: { color: string; strength: number }, weight: number) => {
    if (t.strength <= 0 || weight <= 0) return;
    const rgb = hexRgb(t.color);
    const y = Math.max(luma(rgb), 1e-3);
    const k = t.strength * weight;
    c = [
      c[0] * (1 - k + (k * rgb[0]) / y),
      c[1] * (1 - k + (k * rgb[1]) / y),
      c[2] * (1 - k + (k * rgb[2]) / y),
    ];
  };
  tone(look.shadows, 1 - smoothstep(0, pivot, lum));
  tone(look.highlights, smoothstep(pivot, 1, lum));
  if (look.vignette.strength > 0) {
    const dx = (position.x - 0.5) * aspect;
    const dy = position.y - 0.5;
    const d = Math.hypot(dx, dy) / (0.5 * Math.hypot(aspect, 1));
    const start = look.vignette.size;
    const f = 1 - look.vignette.strength * smoothstep(start, start + look.vignette.softness, d);
    c = [c[0] * f, c[1] * f, c[2] * f];
  }
  return [clamp01(c[0]), clamp01(c[1]), clamp01(c[2])];
}
