import { describe, expect, it } from 'vitest';
import { areaOf, intersectAreas, ringsOf, signedArea, unionAreas } from '../src/index';
import type { Area } from '../src/types';

const ring = (xy: [number, number][]) => xy.map(([x, y]) => ({ x, y }));

// Regression (found by the union property test, seed -943415825): Clipper returned a ring that
// touches itself, enclosing a small loop of opposite winding. splitPinchedRing turned that loop
// into an outer ring, so its 14.3 px² were added instead of subtracted.
describe('pinched rings with a loop of opposite winding', () => {
  const a: Area = [
    {
      outer: ring([
        [-198, -9],
        [-199, -9],
        [-199, -13],
        [-198, -13],
      ]),
      holes: [],
    },
  ];
  const b: Area = [
    {
      outer: ring([
        [-399.39, -35.83],
        [-344, -33.78],
        [-294.95, -30.84],
        [-254.39, -27.11],
        [-224.07, -22.76],
        [-205.34, -17.99],
        [-199, -13],
        [-205.34, -8.01],
        [-208.65, -7.17],
        [-187.15, -10.99],
        [-153.72, -14.55],
        [-112, -17.32],
        [-64.24, -19.16],
        [-13.02, -19.97],
        [38.9, -19.7],
        [88.72, -18.36],
        [133.76, -16.04],
        [171.59, -12.86],
        [200.17, -8.98],
        [217.96, -4.61],
        [224, 0],
        [217.96, 4.61],
        [200.17, 8.98],
        [171.59, 12.86],
        [133.76, 16.04],
        [88.72, 18.36],
        [38.9, 19.7],
        [-13.02, 19.97],
        [-64.24, 19.16],
        [-112, 17.32],
        [-153.72, 14.55],
        [-187.15, 10.99],
        [-210.49, 6.84],
        [-222.49, 2.32],
        [-222.49, -2.32],
        [-211.65, -6.4],
        [-224.07, -3.24],
        [-254.39, 1.11],
        [-294.95, 4.84],
        [-344, 7.78],
        [-399.39, 9.83],
        [-458.69, 10.87],
        [-519.31, 10.87],
        [-578.61, 9.83],
        [-634, 7.78],
        [-683.05, 4.84],
        [-723.61, 1.11],
        [-753.93, -3.24],
        [-772.66, -8.01],
        [-779, -13],
        [-772.66, -17.99],
        [-753.93, -22.76],
        [-723.61, -27.11],
        [-683.05, -30.84],
        [-634, -33.78],
        [-578.61, -35.83],
        [-519.31, -36.87],
        [-458.69, -36.87],
      ]),
      holes: [],
    },
  ];

  it('union area = a + b − a ∩ b, and no piece of an outer ring winds the wrong way', () => {
    const u = unionAreas(a, b);
    const expected = areaOf(a) + areaOf(b) - areaOf(intersectAreas(a, b));
    expect(Math.abs(areaOf(u) - expected)).toBeLessThan(1);
    const outerSigns = u.map((p) => Math.sign(signedArea(p.outer)));
    expect(new Set(outerSigns).size).toBe(1);
    for (const p of u)
      for (const h of p.holes) expect(Math.sign(signedArea(h))).toBe(-(outerSigns[0] ?? 1));
    expect(ringsOf(u).length).toBeGreaterThanOrEqual(2); // the loop survives, as a hole
  });
});
