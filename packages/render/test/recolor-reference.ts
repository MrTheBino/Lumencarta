import type { Gradient, GradientStop } from '@lumencarta/core';
import { isColorablePixel, type ColorableLimits, type Recolor } from '../src/recolor';

// How colours were applied until 0.18.0 (phase 19): slow, because it makes arrays for every pixel, but
// the reference for what recolorPixels must give, byte for byte. Do not change it along with the code.

function gradientColor(stops: Gradient, brightness: number): [number, number, number] {
  const rgb = (stop: GradientStop): [number, number, number] => [
    parseInt(stop.color.slice(0, 2), 16),
    parseInt(stop.color.slice(2, 4), 16),
    parseInt(stop.color.slice(4, 6), 16),
  ];
  const first = stops[0];
  if (!first) return [0, 0, 0];
  let before = first;
  for (const stop of stops) {
    if (stop.at >= brightness) {
      const t = stop.at > before.at ? (brightness - before.at) / (stop.at - before.at) : 0;
      if (stop === before || t >= 1) return rgb(stop);
      const a = rgb(before);
      const b = rgb(stop);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    before = stop;
  }
  return rgb(before);
}

export function referencePixels(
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
