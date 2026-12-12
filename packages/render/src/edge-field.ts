import { ringsOf, type Area } from '@lumencarta/geometry';

/** How opaque a painted floor is at evenly spaced samples (phase 17). */
export interface EdgeField {
  /** Map position of the first sample. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Map pixels between samples. */
  readonly step: number;
  /** 0 see-through … 1 opaque, row by row. */
  readonly alpha: Float32Array;
}

/** At most about this many samples, so a huge floor does not take seconds. */
const MAX_SAMPLES = 400_000;

/**
 * The soft edge of a floor: opacity rises with the distance to the nearest edge (holes included)
 * and is full `widthPx` inside. It is 0 on the edge and outside. `smoothness` rounds the creases
 * where edges meet. `invert` turns it round: full on the edge, 0 from `widthPx` inwards.
 *
 * Only samples near an edge are measured, so the cost grows with the length of the outline.
 */
export function edgeField(
  area: Area,
  widthPx: number,
  smoothness: number,
  invert: boolean,
): EdgeField {
  // Rounding reaches as far again as its radius: the plain rise ends earlier by that much, so the
  // floor is full exactly at `widthPx` either way.
  const rise = widthPx / (1 + smoothness / 2);
  const rings = ringsOf(area);
  const points = rings.flat();
  const x0 = Math.min(...points.map((p) => p.x));
  const y0 = Math.min(...points.map((p) => p.y));
  const w = Math.max(...points.map((p) => p.x)) - x0;
  const h = Math.max(...points.map((p) => p.y)) - y0;
  const step = Math.max(1, widthPx / 16, Math.sqrt((w * h) / MAX_SAMPLES));
  const x = x0 - step;
  const y = y0 - step;
  const width = Math.ceil(w / step) + 3;
  const height = Math.ceil(h / step) + 3;
  const distance = new Float32Array(width * height).fill(rise);
  const left = new Float32Array(width * height); // edges crossed to the left: odd means inside
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a && b) {
        measureEdge(distance, width, height, step, a.x - x, a.y - y, b.x - x, b.y - y, rise);
        countCrossings(left, width, height, step, a.x - x, a.y - y, b.x - x, b.y - y);
      }
    }
  const alpha = new Float32Array(width * height);
  for (let j = 0; j < height; j++) {
    let crossed = 0;
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      crossed += left[k] ?? 0;
      if (crossed % 2 === 1) alpha[k] = (distance[k] ?? 0) / rise;
    }
  }
  const radius = Math.floor((smoothness * rise) / 4 / step);
  if (radius > 0) {
    const round = blur(blur(alpha, width, height, radius), width, height, radius);
    for (let k = 0; k < alpha.length; k++) {
      // The blur reaches past the edge: there the plain rise keeps it at 0.
      const near = Math.min(1, ((alpha[k] ?? 0) * rise) / (radius * step));
      alpha[k] = Math.min(1, round[k] ?? 0) * near;
    }
  }
  if (invert) for (let k = 0; k < alpha.length; k++) alpha[k] = 1 - (alpha[k] ?? 0);
  return { x, y, width, height, step, alpha };
}

/** Lowers the distances of the samples within `reach` of the edge a–b (field coordinates). */
function measureEdge(
  out: Float32Array,
  width: number,
  height: number,
  step: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  reach: number,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - reach) / step));
  const i1 = Math.min(width - 1, Math.floor((Math.max(ax, bx) + reach) / step));
  const j0 = Math.max(0, Math.ceil((Math.min(ay, by) - reach) / step));
  const j1 = Math.min(height - 1, Math.floor((Math.max(ay, by) + reach) / step));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const px = i * step - ax;
      const py = j * step - ay;
      const t = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      const k = j * width + i;
      if (d < (out[k] ?? 0)) out[k] = d;
    }
}

/** Counts the edge a–b at the first sample right of it in each row it crosses (even-odd rule). */
function countCrossings(
  out: Float32Array,
  width: number,
  height: number,
  step: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): void {
  for (let j = 0; j < height; j++) {
    const y = j * step;
    if (ay > y === by > y) continue;
    const i = Math.ceil((ax + ((y - ay) / (by - ay)) * (bx - ax)) / step);
    if (i < width) {
      const k = j * width + Math.max(0, i);
      out[k] = (out[k] ?? 0) + 1;
    }
  }
}

/** Box blur over (2 × radius + 1)² samples; outside the field counts as 0. */
function blur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const pass = (from: Float32Array, count: number, length: number, at: number, next: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < count; line++) {
      const start = line * at;
      let sum = 0;
      for (let i = -radius; i < length; i++) {
        sum += i + radius < length ? (from[start + (i + radius) * next] ?? 0) : 0;
        if (i < 0) continue;
        to[start + i * next] = sum / (2 * radius + 1);
        sum -= i - radius >= 0 ? (from[start + (i - radius) * next] ?? 0) : 0;
      }
    }
    return to;
  };
  return pass(pass(source, height, width, width, 1), width, height, 1, width);
}
