import { describe, expect, it } from 'vitest';
import { dashes, waterField, WATER_DARKEN } from '../src/water-field';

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
