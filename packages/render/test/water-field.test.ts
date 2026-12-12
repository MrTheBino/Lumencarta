import { distanceToEdges, pointInArea } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { dashes, shadeField, waterField, WATER_DARKEN } from '../src/water-field';

const square = [
  {
    outer: [
      { x: 0, y: 0 },
      { x: 1024, y: 0 },
      { x: 1024, y: 1024 },
      { x: 0, y: 1024 },
    ],
    holes: [],
  },
];

describe('waterField', () => {
  it('runs linearly from shallow at the shore to deep at the blend distance (measured)', () => {
    const f = waterField(square, '000000', 'c8c8c8', 384, 32);
    const at = (mx: number, my: number) => {
      const i = Math.floor((mx - f.x) / f.step);
      const j = Math.floor((my - f.y) / f.step);
      return f.rgba[(j * f.width + i) * 4] ?? -1;
    };
    // Sample centres: (16, 512) is 16 px from the shore, (208, 512) is 208 px, (512, 512) is deep.
    expect(at(16, 512)).toBe(Math.round(200 * (1 - 16 / 384) * WATER_DARKEN));
    expect(at(208, 512)).toBe(Math.round(200 * (1 - 208 / 384) * WATER_DARKEN));
    expect(at(512, 512)).toBe(0);
    // Outside the water the shore colour, so filtering does not darken the edge.
    expect(at(-16, 512)).toBe(Math.round(200 * WATER_DARKEN));
    expect(f.rgba[3]).toBe(255);
  });

  it('follows the distance to the nearest shore, islands included, at every sample', () => {
    // Multiples of 16 put many shores exactly on sample centres.
    const at = fc.integer({ min: 0, max: 60 }).map((n) => n * 16);
    const ring = fc.array(fc.record({ x: at, y: at }), { minLength: 3, maxLength: 8 });
    const polygon = fc.record({ outer: ring, holes: fc.array(ring, { maxLength: 2 }) });
    fc.assert(
      fc.property(
        fc.array(polygon, { minLength: 1, maxLength: 2 }),
        fc.integer({ min: 20, max: 500 }),
        (area, blend) => {
          const f = waterField(area, '000000', 'ffffff', blend, 32);
          for (let j = 0; j < f.height; j++)
            for (let i = 0; i < f.width; i++) {
              const p = { x: f.x + (i + 0.5) * 32, y: f.y + (j + 0.5) * 32 };
              const t = pointInArea(area, p) ? Math.min(1, distanceToEdges(area, p) / blend) : 0;
              const red = f.rgba[(j * f.width + i) * 4] ?? -1;
              const expected = 255 * (1 - t) * WATER_DARKEN;
              if (Math.abs(red - expected) > 0.5 + 1e-6)
                throw new Error(`sample ${i}, ${j}: ${red} instead of ${expected}`);
            }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('stays fast for a large lake with a detailed shore (Q-164)', () => {
    // 60 cells across, 400 shore edges: took 4 s with every sample measured against every edge,
    // takes about 20 ms now.
    const r = 30 * 256;
    const outer = Array.from({ length: 400 }, (_, i) => ({
      x: r + r * Math.cos((i / 200) * Math.PI),
      y: r + r * Math.sin((i / 200) * Math.PI),
    }));
    const start = performance.now();
    const f = waterField([{ outer, holes: [] }], '000000', 'ffffff', 384, 32);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(f.width).toBeGreaterThan(400);
  });
});

describe('dashes', () => {
  it('splits a ring into deterministic dashes that stay on the ring', () => {
    const ring = square[0]?.outer ?? [];
    const a = dashes(ring, 100, 40, 7);
    expect(a).toEqual(dashes(ring, 100, 40, 7));
    expect(a).not.toEqual(dashes(ring, 100, 40, 8));
    expect(a.length).toBeGreaterThan(20);
    for (const line of a)
      for (const p of line) {
        const onEdge =
          p.x === 0 || p.y === 0 || Math.abs(p.x - 1024) < 1e-9 || Math.abs(p.y - 1024) < 1e-9;
        expect(onEdge).toBe(true);
      }
    const drawn = a.reduce(
      (sum, l) =>
        sum +
        l
          .slice(1)
          .reduce((s, p, i) => s + Math.hypot(p.x - (l[i]?.x ?? 0), p.y - (l[i]?.y ?? 0)), 0),
      0,
    );
    expect(drawn / 4096).toBeGreaterThan(0.55);
    expect(drawn / 4096).toBeLessThan(0.9);
    expect(dashes([], 10, 10, 1)).toEqual([]);
  });
});

describe('shadeField', () => {
  const point = fc.record({
    x: fc.integer({ min: -300, max: 600 }),
    y: fc.integer({ min: -300, max: 600 }),
  });
  const line = fc.record({
    points: fc.array(point, { minLength: 1, maxLength: 7 }),
    closed: fc.boolean(),
  });

  it('fades with the distance to the nearest wall, at every sample', () => {
    fc.assert(
      fc.property(
        fc.array(line, { minLength: 1, maxLength: 3 }),
        fc.integer({ min: 5, max: 200 }),
        fc.integer({ min: 4, max: 20 }),
        (lines, reach, step) => {
          const f = shadeField(lines, reach, 0.5, '102030', step);
          if (!f) throw new Error('no field');
          for (let j = 0; j < f.height; j++)
            for (let i = 0; i < f.width; i++) {
              const x = f.x + (i + 0.5) * step;
              const y = f.y + (j + 0.5) * step;
              // The slow, plain way: every sample against every edge.
              let d = Infinity;
              for (const { points, closed } of lines)
                points.forEach((a, k) => {
                  if (!closed && k === points.length - 1) return;
                  const b = points[(k + 1) % points.length] ?? a;
                  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
                  const along = (x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y);
                  const t = l2 > 0 ? Math.max(0, Math.min(1, along / l2)) : 0;
                  d = Math.min(d, Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y)));
                });
              const alpha = f.rgba[(j * f.width + i) * 4 + 3] ?? -1;
              const expected = 127.5 * Math.max(0, 1 - d / reach);
              if (Math.abs(alpha - expected) > 0.5 + 1e-6)
                throw new Error(`sample ${i}, ${j}: ${alpha} instead of ${expected}`);
            }
        },
      ),
      { numRuns: 50 },
    );
  });

  it('stays fast for a large room with many walls (Q-164)', () => {
    // 149 x 72 cells at 256 px with 450 wall edges: measuring every sample against every edge
    // took minutes, measuring only near the edges takes about a quarter of a second.
    const cell = 256;
    const bays = 112;
    const bay = (149 * cell) / bays;
    const points = Array.from({ length: bays }, (_, i) => [
      { x: i * bay, y: 0 },
      { x: i * bay, y: 30 * cell },
      { x: (i + 0.5) * bay, y: 30 * cell },
      { x: (i + 0.5) * bay, y: 0 },
    ]).flat();
    points.push({ x: 149 * cell, y: 72 * cell }, { x: 0, y: 72 * cell });
    const start = performance.now();
    const f = shadeField([{ points, closed: true }], cell / 4, 0.5, '000000', cell / 32);
    expect(performance.now() - start).toBeLessThan(3000);
    expect(f?.width).toBeGreaterThan(4000);
  });
});
