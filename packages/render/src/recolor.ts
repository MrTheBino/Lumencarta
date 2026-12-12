import { gradientColor, type Gradient, type SurfaceColor, type TintMode } from '@lumencarta/core';

/** Which pixels of a colourable image take the tint (`ColorLimits` of `@lumencarta/ddpack`). */
export interface ColorableLimits {
  readonly minRedness: number;
  readonly minSaturation: number;
  readonly redTolerance: number;
}

/** A colour with every value given, ready to apply. */
export interface Recolor {
  readonly tint: readonly [number, number, number] | null;
  readonly mode: TintMode;
  /** Instead of a tint: a colour for every brightness, sorted. */
  readonly gradient: Gradient | null;
  readonly hue: number;
  readonly saturation: number;
  readonly brightness: number;
  readonly contrast: number;
}

/** The colour to apply, or null when the image is drawn as it is. */
export function recolorOf(color: SurfaceColor | undefined, fallback: TintMode): Recolor | null {
  const { hue = 0, saturation = 0, brightness = 0, contrast = 0 } = color?.adjust ?? {};
  const hex = color?.tint;
  const gradient = color?.gradient ?? null;
  if (hex === undefined && !gradient && !hue && !saturation && !brightness && !contrast)
    return null;
  const byte = (i: number) => parseInt((hex ?? '').slice(i, i + 2), 16);
  return {
    tint: hex === undefined ? null : [byte(0), byte(2), byte(4)],
    mode: color?.tintMode ?? fallback,
    gradient,
    hue,
    saturation,
    brightness,
    contrast,
  };
}

/** One text per look: the key of a recoloured copy. */
export function recolorKey(c: Recolor): string {
  return [c.tint?.join(',') ?? '-', c.tint ? c.mode : '-', c.hue, c.saturation, c.brightness]
    .concat(c.contrast, c.gradient?.map((s) => `${String(s.at)}:${s.color}`).join(',') ?? '-')
    .join('|');
}

/**
 * Whether a pixel belongs to the colourable part (0–255 channels): green and blue nearly equal, red
 * clearly stronger (docs/behavior/dungeondraft-objects.md).
 */
export function isColorablePixel(r: number, g: number, b: number, limits: ColorableLimits) {
  const others = (g + b) / 510;
  return (
    Math.abs(g - b) / 255 <= limits.redTolerance &&
    1 - others >= limits.minSaturation &&
    r / 255 - others > limits.minRedness
  );
}

/**
 * Recolours straight (not premultiplied) RGBA pixels in place; alpha stays. `limits` marks an image
 * with a colourable part: that part becomes red × tint, as DungeonDraft draws it (measured), or the
 * gradient's colour at the brightness of its red, and only the rest is adjusted. `seeThrough`: also change pixels of alpha 0, whose colours terrain
 * shows all the same.
 */
export function recolorPixels(
  rgba: Uint8ClampedArray,
  color: Recolor,
  limits?: ColorableLimits,
  seeThrough = false,
): void {
  const { tint, mode, gradient } = color;
  const adjust = adjuster(color);
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0 && !seeThrough) continue;
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    if ((tint ?? gradient) && limits && isColorablePixel(r, g, b, limits)) {
      const at = gradient && gradientColor(gradient, r / 255);
      for (const k of [0, 1, 2] as const) rgba[i + k] = at ? at[k] : (r * (tint?.[k] ?? 255)) / 255;
      continue;
    }
    let c = adjust(r, g, b);
    // On a colourable image the tint or gradient belongs to the colourable part alone.
    if (gradient && !limits)
      c = gradientColor(gradient, (LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2]) / 255);
    if (tint && !limits) {
      const red = c[0];
      for (const k of [0, 1, 2] as const)
        c[k] = ((mode === 'recolor' ? red : c[k]) * tint[k]) / 255;
    }
    rgba[i] = c[0];
    rgba[i + 1] = c[1];
    rgba[i + 2] = c[2];
  }
}

type Rgb = [number, number, number];

/** Hue, saturation, brightness and contrast, in this order, on 0–255 channels. */
function adjuster(color: Recolor): (r: number, g: number, b: number) => Rgb {
  const { hue, saturation, brightness, contrast } = color;
  const turn = hueMatrix(hue);
  const contrastFactor = contrast > 0 ? 1 + 2 * contrast : 1 + contrast;
  const clamp = (v: number) => Math.min(255, Math.max(0, v));
  return (r, g, b) => {
    let c: Rgb = [r, g, b];
    if (hue !== 0)
      c = turn.map(([x, y, z]) => clamp(x * c[0] + y * c[1] + z * c[2])) as unknown as Rgb;
    if (saturation !== 0) {
      const grey = LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
      c = c.map((v) => clamp(grey + (v - grey) * (1 + saturation))) as Rgb;
    }
    if (brightness !== 0)
      c = c.map((v) => (brightness > 0 ? v + (255 - v) * brightness : v * (1 + brightness))) as Rgb;
    if (contrast !== 0) c = c.map((v) => clamp((v - 127.5) * contrastFactor + 127.5)) as Rgb;
    return c;
  };
}

/** Weights of the channels in how bright a colour looks (Rec. 709). */
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** Turns colours around the grey axis; greys stay exactly as they are. */
function hueMatrix(degrees: number): readonly (readonly [number, number, number])[] {
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const third = (1 - cos) / 3;
  const side = Math.sin(a) / Math.sqrt(3);
  return [
    [cos + third, third - side, third + side],
    [third + side, cos + third, third - side],
    [third - side, third + side, cos + third],
  ];
}
