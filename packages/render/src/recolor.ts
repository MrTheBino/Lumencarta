import { gradientReader, type Gradient, type SurfaceColor, type TintMode } from '@lumencarta/core';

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
  // This runs for every pixel of every copy, so nothing in the loop makes an array or an object
  // (phase 19: about 7 times faster). recolor-reference.ts in the tests holds it to the same bytes.
  const { tint, mode, hue, saturation, brightness, contrast } = color;
  const gradient = color.gradient && gradientReader(color.gradient);
  const picked: [number, number, number] = [0, 0, 0];
  const [tintR, tintG, tintB] = tint ?? [255, 255, 255];
  const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = hueMatrix(hue);
  const saturate = 1 + saturation;
  const darken = 1 + brightness;
  const contrastFactor = contrast > 0 ? 1 + 2 * contrast : 1 + contrast;
  // On a colourable image the tint or gradient belongs to the colourable part alone.
  const part = (tint ?? gradient) && limits ? limits : null;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0 && !seeThrough) continue;
    let r = rgba[i] ?? 0;
    let g = rgba[i + 1] ?? 0;
    let b = rgba[i + 2] ?? 0;
    if (part && isColorablePixel(r, g, b, part)) {
      if (gradient) {
        gradient(r / 255, picked);
        rgba[i] = picked[0];
        rgba[i + 1] = picked[1];
        rgba[i + 2] = picked[2];
      } else {
        rgba[i] = (r * tintR) / 255;
        rgba[i + 1] = (r * tintG) / 255;
        rgba[i + 2] = (r * tintB) / 255;
      }
      continue;
    }
    if (hue !== 0) {
      const x = clamp(rr * r + rg * g + rb * b);
      const y = clamp(gr * r + gg * g + gb * b);
      b = clamp(br * r + bg * g + bb * b);
      r = x;
      g = y;
    }
    if (saturation !== 0) {
      const grey = luma(r, g, b);
      r = clamp(grey + (r - grey) * saturate);
      g = clamp(grey + (g - grey) * saturate);
      b = clamp(grey + (b - grey) * saturate);
    }
    if (brightness > 0) {
      r += (255 - r) * brightness;
      g += (255 - g) * brightness;
      b += (255 - b) * brightness;
    } else if (brightness < 0) {
      r *= darken;
      g *= darken;
      b *= darken;
    }
    if (contrast !== 0) {
      r = clamp((r - 127.5) * contrastFactor + 127.5);
      g = clamp((g - 127.5) * contrastFactor + 127.5);
      b = clamp((b - 127.5) * contrastFactor + 127.5);
    }
    if (gradient && !limits) {
      gradient(luma(r, g, b) / 255, picked);
      r = picked[0];
      g = picked[1];
      b = picked[2];
    }
    if (tint && !limits) {
      const red = r;
      const replace = mode === 'recolor';
      r = (red * tintR) / 255;
      g = ((replace ? red : g) * tintG) / 255;
      b = ((replace ? red : b) * tintB) / 255;
    }
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
  }
}

function clamp(v: number): number {
  return Math.min(255, Math.max(0, v));
}

/** How bright a colour looks (Rec. 709). */
function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

type Row = readonly [number, number, number];

/** Turns colours around the grey axis; greys stay exactly as they are. */
function hueMatrix(degrees: number): readonly [Row, Row, Row] {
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
