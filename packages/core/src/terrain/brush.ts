import { nearestOnPolyline, pointInArea, type Area, type Point } from '@lumencarta/geometry';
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
const centre = (x: number, y: number, cellSizePx: number, perCell: number): Point => ({
  x: ((x + 0.5) * cellSizePx) / perCell,
  y: ((y + 0.5) * cellSizePx) / perCell,
});

/** Splat pixel range covering a box of map pixels, clipped to the raster. */
function pixelRange(
  raster: SplatRaster,
  cellSizePx: number,
  box: { minX: number; minY: number; maxX: number; maxY: number },
): { x0: number; y0: number; x1: number; y1: number } {
  const k = raster.perCell / cellSizePx;
  return {
    x0: Math.max(0, Math.floor(box.minX * k)),
    y0: Math.max(0, Math.floor(box.minY * k)),
    x1: Math.min(raster.width - 1, Math.ceil(box.maxX * k)),
    y1: Math.min(raster.height - 1, Math.ceil(box.maxY * k)),
  };
}

/** Distance from `p` to the segment a–b (a point when b is missing). */
function segmentDistance(p: Point, a: Point, b: Point | undefined): number {
  if (!b) return Math.hypot(p.x - a.x, p.y - a.y);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

type Brush = Omit<BrushStroke, 'points'>;

/** Coverage (0–1) at map point `p` whose distance to the stroke is `d`. */
function coverageAt(brush: Brush, p: Point, d: number): number {
  const r = brush.radius;
  const noise =
    brush.fray > 0
      ? (valueNoise(p.x, p.y, Math.max(4, r / 3), brush.seed) - 0.5) * brush.fray * r * 0.7
      : 0;
  const dist = d + noise;
  const inner = r * (1 - Math.min(1, Math.max(0, brush.softness)));
  if (dist <= inner) return 1;
  if (dist >= r) return 0;
  return smooth(1 - (dist - inner) / (r - inner));
}

/** Coverage (0–1) of a whole brush stroke at map point `p`. */
export function strokeCoverage(stroke: BrushStroke, p: Point): number {
  const first = stroke.points[0];
  if (!first) return 0;
  let d = segmentDistance(p, first, stroke.points.length === 1 ? undefined : stroke.points[1]);
  for (let i = 1; i + 1 < stroke.points.length; i++) {
    const a = stroke.points[i];
    if (a) d = Math.min(d, segmentDistance(p, a, stroke.points[i + 1]));
  }
  return coverageAt(stroke, p, d);
}

/**
 * Calls `visit` with every splat pixel the segment a–b (or the point a) of a brush touches and the
 * coverage there; returns the pixel range, or null when the brush paints nothing.
 */
function segmentCoverage(
  raster: SplatRaster,
  cellSizePx: number,
  brush: Brush,
  a: Point,
  b: Point | undefined,
  visit: (key: number, coverage: number) => void,
): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!(brush.radius > 0)) return null;
  const p = b ?? a;
  const r = brush.radius * (1 + brush.fray * 0.35);
  const range = pixelRange(raster, cellSizePx, {
    minX: Math.min(a.x, p.x) - r,
    minY: Math.min(a.y, p.y) - r,
    maxX: Math.max(a.x, p.x) + r,
    maxY: Math.max(a.y, p.y) + r,
  });
  if (range.x0 > range.x1 || range.y0 > range.y1) return null;
  for (let y = range.y0; y <= range.y1; y++)
    for (let x = range.x0; x <= range.x1; x++) {
      const c = centre(x, y, cellSizePx, raster.perCell);
      visit(y * raster.width + x, coverageAt(brush, c, segmentDistance(c, a, b)));
    }
  return range;
}

/**
 * Paints a stroke point by point (the editor's live preview). Each splat pixel keeps the highest
 * coverage of any segment so far and is mixed once from its original weights, so the result after
 * all points equals painting the whole stroke at once (`paintStroke` uses this class).
 */
export class StrokePainter {
  readonly #cover = new Map<number, number>();
  readonly #base = new Map<number, Uint8Array>();
  #last: Point | null = null;

  constructor(
    private readonly raster: SplatRaster,
    private readonly cellSizePx: number,
    private readonly brush: Brush,
  ) {}

  /** Adds the next point; returns the bounds of the splat pixels touched (or null). */
  add(p: Point): { x0: number; y0: number; x1: number; y1: number } | null {
    const a = this.#last ?? p;
    const b = this.#last ? p : undefined;
    this.#last = p;
    const width = this.raster.width;
    return segmentCoverage(this.raster, this.cellSizePx, this.brush, a, b, (key, coverage) => {
      if (coverage <= (this.#cover.get(key) ?? 0)) return;
      this.#cover.set(key, coverage);
      const x = key % width;
      const y = Math.floor(key / width);
      let base = this.#base.get(key);
      if (!base) {
        base = Uint8Array.from(this.raster.get(x, y));
        this.#base.set(key, base);
      }
      this.raster.set(
        x,
        y,
        mixPixel(base, this.brush.slot, Math.min(1, coverage * this.brush.opacity)),
      );
    });
  }

  /** Number of splat pixels whose weights differ from before the stroke. */
  changed(): number {
    let n = 0;
    for (const [key, base] of this.#base) {
      const now = this.raster.get(key % this.raster.width, Math.floor(key / this.raster.width));
      if (now.some((w, k) => w !== base[k])) n++;
    }
    return n;
  }
}

/**
 * Paints one stroke into the raster. Returns the number of splat pixels changed.
 *
 * The result equals adding the points one by one with `StrokePainter` (the editor's live preview):
 * there a pixel is mixed again from its original weights whenever its coverage grows, so it ends
 * as its original weights mixed once with its highest coverage. This computes that directly –
 * every pixel's highest coverage first, then one mix per pixel – which spares the repeated mixes
 * of a long stroke (phase 16: 290 ms on releasing a 763-point mood stroke).
 */
export function paintStroke(raster: SplatRaster, cellSizePx: number, stroke: BrushStroke): number {
  const cover = new Map<number, number>();
  let last: Point | null = null;
  for (const p of stroke.points) {
    segmentCoverage(raster, cellSizePx, stroke, last ?? p, last ? p : undefined, (key, c) => {
      if (c > (cover.get(key) ?? 0)) cover.set(key, c);
    });
    last = p;
  }
  let changed = 0;
  for (const [key, coverage] of cover) {
    const x = key % raster.width;
    const y = Math.floor(key / raster.width);
    const base = raster.get(x, y);
    const mixed = mixPixel(base, stroke.slot, Math.min(1, coverage * stroke.opacity));
    if (mixed.some((w, k) => w !== base[k])) {
      raster.set(x, y, mixed);
      changed++;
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
      const c = centre(x, y, cellSizePx, raster.perCell);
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
