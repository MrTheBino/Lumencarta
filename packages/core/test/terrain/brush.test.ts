import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  fillArea,
  mixPixel,
  paintStroke,
  StrokePainter,
  strokeCoverage,
} from '../../src/terrain/brush';
import { SplatRaster } from '../../src/terrain/raster';

const stroke = (over: Partial<Parameters<typeof paintStroke>[2]> = {}) => ({
  points: [
    { x: 256, y: 256 },
    { x: 768, y: 256 },
  ],
  radius: 128,
  softness: 0.5,
  opacity: 1,
  fray: 0,
  seed: 1,
  slot: 1,
  ...over,
});

describe('mixPixel', () => {
  it('always sums to 255 and moves towards the slot', () => {
    fc.assert(
      fc.property(
        fc.array(fc.nat(255), { minLength: 4, maxLength: 4 }),
        fc.integer({ min: 0, max: 3 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (raw, slot, strength) => {
          const total = raw.reduce((a, b) => a + b, 0) || 1;
          const w = raw.map((v) => Math.floor((v * 255) / total));
          w[0] = (w[0] ?? 0) + 255 - w.reduce((a, b) => a + b, 0);
          const out = mixPixel(Uint8Array.from(w), slot, strength);
          expect(out.reduce((a, b) => a + b, 0)).toBe(255);
          expect(out.every((v) => v >= 0 && v <= 255)).toBe(true);
          expect(out[slot]).toBeGreaterThanOrEqual((w[slot] ?? 0) - 1);
        },
      ),
    );
    expect(mixPixel(Uint8Array.from([255, 0, 0, 0]), 2, 1)).toEqual([0, 0, 255, 0]);
    expect(mixPixel(Uint8Array.from([255, 0, 0, 0]), 2, 0.5)).toEqual([127, 0, 128, 0]);
  });
});

describe('paintStroke', () => {
  it('paints a hard core, a soft edge and nothing beyond the radius', () => {
    const raster = new SplatRaster(10, 10, 4, {});
    const changed = paintStroke(raster, 256, stroke());
    expect(changed).toBeGreaterThan(0);
    // Splat pixel centres at (i + 0.5) × 64 px. Pixel (7, 3) is on the line (x 480, y 224 → d 32).
    expect(Array.from(raster.get(7, 3))).toEqual([0, 255, 0, 0]);
    // Pixel (7, 5): d = 352 - 256 = 96, in the soft band (inner 64, outer 128).
    const soft = raster.get(7, 5)[1] ?? 0;
    expect(soft).toBeGreaterThan(0);
    expect(soft).toBeLessThan(255);
    // Pixel (7, 6): d = 160 > 128, untouched.
    expect(Array.from(raster.get(7, 6))).toEqual([255, 0, 0, 0]);
  });

  it('does not depend on how densely the stroke is sampled', () => {
    const a = new SplatRaster(10, 10, 4, {});
    const b = new SplatRaster(10, 10, 4, {});
    paintStroke(a, 256, stroke());
    paintStroke(
      b,
      256,
      stroke({ points: [0, 1, 2, 3, 4].map((i) => ({ x: 256 + i * 128, y: 256 })) }),
    );
    expect(a.toTiles()).toEqual(b.toTiles());
  });

  it('is deterministic with fray, and the seed changes the edge only', () => {
    const run = (seed: number) => {
      const r = new SplatRaster(10, 10, 4, {});
      paintStroke(r, 256, stroke({ fray: 1, seed }));
      return r.toTiles();
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
    expect(strokeCoverage(stroke({ points: [] }), { x: 0, y: 0 })).toBe(0);
  });

  it('erases back to slot 1 and drops tiles that become default', () => {
    const raster = new SplatRaster(10, 10, 4, {});
    paintStroke(raster, 256, stroke());
    const painted = raster.toTiles();
    expect(Object.keys(painted)).toEqual(['0,0']);
    const again = new SplatRaster(10, 10, 4, painted);
    paintStroke(again, 256, stroke({ slot: 0, radius: 400, softness: 0 }));
    expect(again.toTiles()).toEqual({});
  });

  it('clips to the map and ignores empty strokes', () => {
    const raster = new SplatRaster(2, 2, 4, {});
    expect(paintStroke(raster, 256, stroke({ points: [{ x: 5000, y: 5000 }] }))).toBe(0);
    expect(paintStroke(raster, 256, stroke({ points: [] }))).toBe(0);
    expect(paintStroke(raster, 256, stroke({ radius: 0 }))).toBe(0);
    expect(paintStroke(raster, 256, stroke({ points: [{ x: 0, y: 0 }] }))).toBeGreaterThan(0);
  });
});

describe('StrokePainter', () => {
  it('property: adding points one by one gives exactly the same tiles as paintStroke', () => {
    const point = fc.record({
      x: fc.double({ min: -100, max: 2700, noNaN: true }),
      y: fc.double({ min: -100, max: 2700, noNaN: true }),
    });
    fc.assert(
      fc.property(
        fc.array(point, { minLength: 1, maxLength: 6 }),
        fc.record({
          radius: fc.double({ min: 10, max: 600, noNaN: true }),
          softness: fc.double({ min: 0, max: 1, noNaN: true }),
          opacity: fc.double({ min: 0, max: 1, noNaN: true }),
          fray: fc.double({ min: 0, max: 1, noNaN: true }),
          seed: fc.nat(),
          slot: fc.integer({ min: 0, max: 3 }),
        }),
        (points, brush) => {
          const base = new SplatRaster(10, 10, 4, {});
          paintStroke(base, 256, stroke({ slot: 2, radius: 300 })); // something to paint over
          const tiles = base.toTiles();
          const whole = new SplatRaster(10, 10, 4, tiles);
          const changedWhole = paintStroke(whole, 256, { ...brush, points });
          const live = new SplatRaster(10, 10, 4, tiles);
          const painter = new StrokePainter(live, 256, brush);
          for (const p of points) painter.add(p);
          expect(live.toTiles()).toEqual(whole.toTiles());
          expect(painter.changed()).toBe(changedWhole);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('reports the touched pixel range, or null outside the map', () => {
    const painter = new StrokePainter(new SplatRaster(4, 4, 4, {}), 256, stroke());
    expect(painter.add({ x: 128, y: 128 })).toEqual({ x0: 0, y0: 0, x1: 4, y1: 4 });
    expect(painter.add({ x: 9000, y: 9000 })).not.toBeNull(); // the segment crosses the map
    expect(
      new StrokePainter(new SplatRaster(4, 4, 4, {}), 256, stroke()).add({ x: 9000, y: 9000 }),
    ).toBeNull();
    expect(
      new StrokePainter(new SplatRaster(4, 4, 4, {}), 256, stroke({ radius: 0 })).add({
        x: 1,
        y: 1,
      }),
    ).toBeNull();
  });
});

describe('fillArea', () => {
  const square = [
    {
      outer: [
        { x: 0, y: 0 },
        { x: 512, y: 0 },
        { x: 512, y: 512 },
        { x: 0, y: 512 },
      ],
      holes: [],
    },
  ];

  it('fills inside only, hard or with a soft edge', () => {
    const hard = new SplatRaster(4, 4, 4, {});
    expect(fillArea(hard, 256, square, 2, 1, 0)).toBe(64); // 8 × 8 splat pixels
    expect(Array.from(hard.get(0, 0))).toEqual([0, 0, 255, 0]);
    expect(Array.from(hard.get(8, 0))).toEqual([255, 0, 0, 0]);
    const soft = new SplatRaster(4, 4, 4, {});
    fillArea(soft, 256, square, 2, 1, 128);
    expect(soft.get(0, 0)[2]).toBeLessThan(255);
    expect(Array.from(soft.get(4, 4))).toEqual([0, 0, 255, 0]);
    expect(fillArea(soft, 256, [], 2, 1, 0)).toBe(0);
  });
});

describe('paintStroke equals the live preview (phase 16)', () => {
  it('property: one mix per pixel at its highest coverage gives exactly the point-by-point result', () => {
    const point = fc.record({
      x: fc.integer({ min: -100, max: 1600 }),
      y: fc.integer({ min: -100, max: 1600 }),
    });
    const stroke = fc.record({
      points: fc.array(point, { minLength: 1, maxLength: 12 }),
      radius: fc.integer({ min: 0, max: 400 }),
      softness: fc.double({ min: 0, max: 1, noNaN: true }),
      opacity: fc.double({ min: 0, max: 1, noNaN: true }),
      fray: fc.double({ min: 0, max: 1, noNaN: true }),
      seed: fc.nat(1000),
      slot: fc.integer({ min: 0, max: 3 }),
    });
    fc.assert(
      fc.property(stroke, stroke, (before, s) => {
        // Both start from the same painted raster (not only default weights).
        const start = new SplatRaster(6, 6, 4, {});
        paintStroke(start, 256, before);
        const tiles = start.toTiles();
        const batch = new SplatRaster(6, 6, 4, tiles);
        const preview = new SplatRaster(6, 6, 4, tiles);
        const changedBatch = paintStroke(batch, 256, s);
        const painter = new StrokePainter(preview, 256, s);
        for (const p of s.points) painter.add(p);
        expect(batch.toTiles()).toEqual(preview.toTiles());
        expect(changedBatch).toBe(painter.changed());
      }),
      { numRuns: 100 }, // the plain case is also covered by the test above
    );
  });
});
