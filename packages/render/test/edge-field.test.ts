import { distanceToEdges, pointInArea, rectangle, type Area } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { edgeField, type EdgeField } from '../src/edge-field';

/** The field at a map position (bilinear, as the GPU reads it). */
function at(f: EdgeField, x: number, y: number): number {
  const u = (x - f.x) / f.step;
  const v = (y - f.y) / f.step;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = (di: number, dj: number) => f.alpha[(j + dj) * f.width + i + di] ?? 0;
  const s = u - i;
  const t = v - j;
  return (a(0, 0) * (1 - s) + a(1, 0) * s) * (1 - t) + (a(0, 1) * (1 - s) + a(1, 1) * s) * t;
}

const hall: Area = [
  {
    outer: rectangle(100, 200, 1000, 800).outer,
    holes: [[...rectangle(500, 500, 200, 200).outer].reverse()],
  },
];

describe('the soft edge of a floor', () => {
  it('rises from 0 at the edge and at holes to 1 at its width', () => {
    const f = edgeField(hall, 160, 0, false);
    expect(at(f, 100, 600)).toBeLessThan(0.07);
    expect(at(f, 180, 600)).toBeCloseTo(0.5, 1);
    expect(at(f, 280, 600)).toBeCloseTo(1);
    expect(at(f, 420, 600)).toBeCloseTo(0.5, 1); // 80 px from the hole
    expect(at(f, 600, 600)).toBe(0); // in the hole
    expect(at(f, 900, 880)).toBeCloseTo(0.75, 1);
  });

  it('inverted it is solid at the edge and empty inside', () => {
    const f = edgeField(hall, 160, 0, true);
    expect(at(f, 100, 600)).toBeGreaterThan(0.93);
    expect(at(f, 280, 600)).toBeCloseTo(0);
  });

  it('smoothness rounds the crease of a corner, keeps 0 at the edge and 1 far inside', () => {
    const hard = edgeField([rectangle(0, 0, 1000, 1000)], 300, 0, false);
    const soft = edgeField([rectangle(0, 0, 1000, 1000)], 300, 1, false);
    // On the diagonal the hard field has a crease: higher than the samples around it.
    const bend = (f: EdgeField) =>
      at(f, 170, 170) - (at(f, 150, 170) + at(f, 170, 190) + at(f, 190, 170) + at(f, 170, 150)) / 4;
    expect(bend(hard)).toBeGreaterThan(bend(soft) * 2);
    expect(at(soft, 0, 500)).toBeLessThan(0.05);
    // Full at the width, not only further in.
    expect(at(soft, 300, 500)).toBeGreaterThan(0.99);
    expect(at(hard, 300, 500)).toBeGreaterThan(0.99);
  });

  it('property: the same as measuring every sample one by one', () => {
    const coord = fc.integer({ min: 0, max: 600 });
    fc.assert(
      fc.property(
        fc.tuple(coord, coord, coord, coord).filter(([a, b, c, d]) => a !== c && b !== d),
        fc.integer({ min: 20, max: 300 }),
        ([x0, y0, x1, y1], width) => {
          // A triangle: edges in every direction.
          const area: Area = [
            {
              outer: [
                { x: x0, y: y0 },
                { x: x1, y: y0 + 0.5 },
                { x: x1 + 0.25, y: y1 },
              ],
              holes: [],
            },
          ];
          const f = edgeField(area, width, 0, false);
          let worst = 0;
          for (let j = 0; j < f.height; j += 3)
            for (let i = 0; i < f.width; i += 3) {
              const p = { x: f.x + i * f.step, y: f.y + j * f.step };
              const d = distanceToEdges(area, p);
              if (d < 1e-3) continue; // on the edge either side is right
              const wanted = pointInArea(area, p) ? Math.min(1, d / width) : 0;
              worst = Math.max(worst, Math.abs((f.alpha[j * f.width + i] ?? 0) - wanted));
            }
          expect(worst).toBeLessThan(1e-4);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('a huge floor stays within the sample limit', () => {
    const f = edgeField([rectangle(0, 0, 25_600, 25_600)], 64, 0, false);
    expect(f.width * f.height).toBeLessThan(420_000);
  });
});
