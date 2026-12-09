import { nearestOnPolyline, pointInArea, type Area, type Point } from '@lumencarta/geometry';
import { SPLAT_PER_CELL } from './codec';
import type { SplatRaster } from './raster';

/** One brush stroke in map pixels (ADR-0014). */
export interface BrushStroke {
  readonly points: readonly Point[];
  /** Brush radius, map pixels. */
  readonly radius: number;
  /** 0 = hard edge, 1 = fully soft (falls off from the centre). */
  readonly softness: number;
  /** 0–1: how strongly the stroke replaces what is there. */
  readonly opacity: number;
  /** 0–1: irregular, frayed edge. */
  readonly fray: number;
  /** Seed of the fray noise; equal seeds give equal strokes. */
  readonly seed: number;
  /** Slot to paint (0-based); slot 0 also erases (back to the default). */
  readonly slot: number;
}

/** Smooth step from 0 to 1. */
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Deterministic value noise in [0, 1] on a lattice of `scale` pixels. */
function valueNoise(x: number, y: number, scale: number, seed: number): number {
  const hash = (ix: number, iy: number): number => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smooth(fx - x0);
  const ty = smooth(fy - y0);
  const top = hash(x0, y0) * (1 - tx) + hash(x0 + 1, y0) * tx;
  const bottom = hash(x0, y0 + 1) * (1 - tx) + hash(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/**
 * Moves the weights of one splat pixel towards `slot` by `strength` (0–1) and rounds them so they
 * sum to 255. The other slots shrink in proportion; on rounding ties the painted slot wins.
 */
export function mixPixel(weights: Uint8Array, slot: number, strength: number): number[] {
  const current = weights[slot] ?? 0;
  const target = current + (255 - current) * strength;
  const rest = 255 - current;
  const exact = Array.from(weights, (w, k) =>
    k === slot ? target : rest > 0 ? (w * (255 - target)) / rest : 0,
  );
  const floored = exact.map(Math.floor);
  let missing = 255 - floored.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, k) => ({ k, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || Number(b.k === slot) - Number(a.k === slot) || a.k - b.k);
  for (const { k } of order) {
    if (missing <= 0) break;
    floored[k] = (floored[k] ?? 0) + 1;
    missing--;
  }
  return floored;
}

/** Centre of splat pixel (x, y) in map pixels. */
const centre = (x: number, y: number, cellSizePx: number): Point => ({
  x: ((x + 0.5) * cellSizePx) / SPLAT_PER_CELL,
  y: ((y + 0.5) * cellSizePx) / SPLAT_PER_CELL,
});

/** Splat pixel range covering a box of map pixels, clipped to the raster. */
function pixelRange(
  raster: SplatRaster,
  cellSizePx: number,
  box: { minX: number; minY: number; maxX: number; maxY: number },
): { x0: number; y0: number; x1: number; y1: number } {
  const k = SPLAT_PER_CELL / cellSizePx;
  return {
    x0: Math.max(0, Math.floor(box.minX * k)),
    y0: Math.max(0, Math.floor(box.minY * k)),
    x1: Math.min(raster.width - 1, Math.ceil(box.maxX * k)),
    y1: Math.min(raster.height - 1, Math.ceil(box.maxY * k)),
  };
}

/** Coverage (0–1) of a brush stroke at map point `p`. */
export function strokeCoverage(stroke: BrushStroke, p: Point): number {
  const first = stroke.points[0];
  if (!first) return 0;
  const d =
    stroke.points.length === 1
      ? Math.hypot(p.x - first.x, p.y - first.y)
      : nearestOnPolyline(stroke.points, false, p).offset;
  const r = stroke.radius;
  const noise =
    stroke.fray > 0
      ? (valueNoise(p.x, p.y, Math.max(4, r / 3), stroke.seed) - 0.5) * stroke.fray * r * 0.7
      : 0;
  const dist = d + noise;
  const inner = r * (1 - Math.min(1, Math.max(0, stroke.softness)));
  if (dist <= inner) return 1;
  if (dist >= r) return 0;
  return smooth(1 - (dist - inner) / (r - inner));
}

/** Paints one stroke into the raster. Returns the number of splat pixels changed. */
export function paintStroke(raster: SplatRaster, cellSizePx: number, stroke: BrushStroke): number {
  if (stroke.points.length === 0 || !(stroke.radius > 0)) return 0;
  const r = stroke.radius * (1 + stroke.fray * 0.35);
  const range = pixelRange(raster, cellSizePx, {
    minX: Math.min(...stroke.points.map((p) => p.x)) - r,
    minY: Math.min(...stroke.points.map((p) => p.y)) - r,
    maxX: Math.max(...stroke.points.map((p) => p.x)) + r,
    maxY: Math.max(...stroke.points.map((p) => p.y)) + r,
  });
  let changed = 0;
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const strength = strokeCoverage(stroke, centre(x, y, cellSizePx)) * stroke.opacity;
      if (strength <= 0) continue;
      const before = raster.get(x, y);
      const after = mixPixel(before, stroke.slot, Math.min(1, strength));
      if (after.some((w, k) => w !== before[k])) {
        raster.set(x, y, after);
        changed++;
      }
    }
  }
  return changed;
}

/**
 * Fills an area with a slot. `softPx` > 0 fades the fill in over that distance inside the edge.
 * Returns the number of splat pixels changed.
 */
export function fillArea(
  raster: SplatRaster,
  cellSizePx: number,
  area: Area,
  slot: number,
  opacity: number,
  softPx: number,
): number {
  const points = area.flatMap((poly) => poly.outer);
  if (points.length === 0) return 0;
  const range = pixelRange(raster, cellSizePx, {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  });
  const rings = area.flatMap((poly) => [poly.outer, ...poly.holes]);
  let changed = 0;
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const c = centre(x, y, cellSizePx);
      if (!pointInArea(area, c)) continue;
      let coverage = 1;
      if (softPx > 0) {
        const edge = Math.min(...rings.map((ring) => nearestOnPolyline(ring, true, c).offset));
        coverage = smooth(Math.min(1, edge / softPx));
      }
      const strength = coverage * opacity;
      if (strength <= 0) continue;
      const before = raster.get(x, y);
      const after = mixPixel(before, slot, Math.min(1, strength));
      if (after.some((w, k) => w !== before[k])) {
        raster.set(x, y, after);
        changed++;
      }
    }
  }
  return changed;
}
