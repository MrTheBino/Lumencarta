import { distanceToEdges, pointInArea, ringsOf, type Area } from '@lumencarta/geometry';

/** DungeonDraft darkens water colours by this factor (measured: dungeondraft-water.md). */
export const WATER_DARKEN = 0.8667;

export interface WaterField {
  /** Top-left of the field in map pixels. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Map pixels per field pixel. */
  readonly step: number;
  readonly rgba: Uint8Array;
}

const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
];

/**
 * Colours of a water area sampled every `step` map pixels (pixel centres): shallow at the shore,
 * deep from `blendPx` inwards, linear in between, times WATER_DARKEN (measured). Samples outside
 * the water get the shore colour, so linear filtering does not darken the edge.
 */
export function waterField(
  area: Area,
  deep: string,
  shallow: string,
  blendPx: number,
  step: number,
): WaterField {
  const points = ringsOf(area).flat();
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.floor(Math.min(...xs) / step) * step - step;
  const y = Math.floor(Math.min(...ys) / step) * step - step;
  const width = Math.max(1, Math.ceil((Math.max(...xs) - x) / step) + 1);
  const height = Math.max(1, Math.ceil((Math.max(...ys) - y) / step) + 1);
  const d = rgb(deep);
  const s = rgb(shallow);
  const rgba = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const p = { x: x + (i + 0.5) * step, y: y + (j + 0.5) * step };
      const inside = pointInArea(area, p);
      const t = inside ? Math.min(1, distanceToEdges(area, p) / blendPx) : 0;
      const o = (j * width + i) * 4;
      for (let k = 0; k < 3; k++)
        rgba[o + k] = Math.round(((s[k] ?? 0) + t * ((d[k] ?? 0) - (s[k] ?? 0))) * WATER_DARKEN);
      rgba[o + 3] = 255;
    }
  }
  return { x, y, width, height, step, rgba };
}

/**
 * Broken ripple strokes along a closed ring: dashes and gaps whose lengths vary deterministically
 * (0.5–1.5 × the given length), so the shore looks hand-drawn. Returns polylines in map pixels.
 */
export function dashes(
  ring: readonly { x: number; y: number }[],
  dash: number,
  gap: number,
  seed: number,
): { x: number; y: number }[][] {
  const pts = ring.length > 0 ? [...ring, ring[0] ?? { x: 0, y: 0 }] : [];
  const at: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] ?? { x: 0, y: 0 };
    const b = pts[i] ?? a;
    at.push((at[i - 1] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = at.at(-1) ?? 0;
  let n = seed >>> 0;
  const vary = (): number => {
    n = (Math.imul(n ^ (n >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return 0.5 + (n % 1000) / 1000;
  };
  /** Points of the ring between arc lengths `from` and `to`. */
  const piece = (from: number, to: number): { x: number; y: number }[] => {
    const out: { x: number; y: number }[] = [];
    const point = (d: number) => {
      let i = 1;
      while (i < at.length - 1 && (at[i] ?? 0) < d) i++;
      const a = pts[i - 1] ?? { x: 0, y: 0 };
      const b = pts[i] ?? a;
      const l = (at[i] ?? 0) - (at[i - 1] ?? 0);
      const t = l > 0 ? (d - (at[i - 1] ?? 0)) / l : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    out.push(point(from));
    for (let i = 1; i < at.length - 1; i++) {
      const d = at[i] ?? 0;
      if (d > from && d < to) out.push(pts[i] ?? point(d));
    }
    out.push(point(to));
    return out;
  };
  const out: { x: number; y: number }[][] = [];
  let d = gap * vary() * 0.5;
  while (d < total) {
    const end = Math.min(total, d + dash * vary());
    if (end - d > 1) out.push(piece(d, end));
    d = end + gap * vary();
  }
  return out;
}
