import { describe, expect, it } from 'vitest';
import { growRing } from '../src/boolean';
import { signedArea } from '../src/measure';
import { isRectangle, roofGeometry } from '../src/roof';
import type { Point } from '../src/types';

const p = (x: number, y: number): Point => ({ x, y });
const rect = (x: number, y: number, w: number, h: number) => [
  p(x, y),
  p(x + w, y),
  p(x + w, y + h),
  p(x, y + h),
];

describe('roofGeometry (ADR-0024)', () => {
  it('a hip roof over a rectangle: one ridge, four hips, no valleys', () => {
    const roof = roofGeometry(rect(0, 0, 300, 100));
    expect(roof.faces).toHaveLength(4);
    expect(roof.ridges).toHaveLength(1);
    expect(roof.hips).toHaveLength(4);
    expect(roof.valleys).toHaveLength(0);
    expect(roof.top).toBeCloseTo(50, 6);
    const ridge = roof.ridges[0];
    expect(Math.min(ridge?.a.x ?? 0, ridge?.b.x ?? 0)).toBeCloseTo(50, 6);
    expect(Math.max(ridge?.a.x ?? 0, ridge?.b.x ?? 0)).toBeCloseTo(250, 6);
  });

  it('a square hip roof is a pyramid: four hips meeting at the top', () => {
    const roof = roofGeometry(rect(0, 0, 100, 100));
    expect(roof.ridges).toHaveLength(0);
    expect(roof.hips).toHaveLength(4);
  });

  it('an L-shaped hip roof has one valley over the inner corner', () => {
    const roof = roofGeometry([
      p(0, 0),
      p(400, 0),
      p(400, 100),
      p(100, 100),
      p(100, 300),
      p(0, 300),
    ]);
    expect(roof.valleys).toHaveLength(1);
    const v = roof.valleys[0];
    // The valley rises from the inner corner (100, 100).
    const low = (v?.ha ?? 1) < (v?.hb ?? 0) ? v?.a : v?.b;
    expect(low?.x).toBeCloseTo(100, 6);
    expect(low?.y).toBeCloseTo(100, 6);
    expect(roof.faces.every((f) => f.heights[0] === 0 && f.heights[1] === 0)).toBe(true);
  });

  it('a gable roof over a rectangle: two faces from the long sides, the ridge in the middle', () => {
    const roof = roofGeometry(rect(0, 0, 300, 100), 'gable');
    expect(roof.faces).toHaveLength(2);
    expect(roof.faces.map((f) => [f.eave.a, f.eave.b])).toEqual([
      [p(0, 0), p(300, 0)],
      [p(300, 100), p(0, 100)],
    ]);
    expect(roof.ridges).toEqual([{ a: p(0, 50), b: p(300, 50), ha: 50, hb: 50 }]);
    expect(roof.hips).toEqual([]);
    expect(roof.top).toBe(50);
    // Upright rectangles: the ridge runs along the long side too.
    const tall = roofGeometry(rect(0, 0, 100, 300), 'gable');
    const r = tall.ridges[0];
    expect([r?.a, r?.b].sort((u, v) => (u?.y ?? 0) - (v?.y ?? 0))).toEqual([p(50, 0), p(50, 300)]);
  });

  it('gable roofs need a rectangle', () => {
    expect(isRectangle(rect(0, 0, 3, 2))).toBe(true);
    expect(isRectangle([p(0, 0), p(3, 0), p(3, 2), p(1.5, 3), p(0, 2)])).toBe(false);
    expect(isRectangle([p(0, 0), p(3, 0), p(4, 2), p(1, 2)])).toBe(false);
    expect(() => roofGeometry([p(0, 0), p(3, 0), p(4, 2), p(1, 2)], 'gable')).toThrow(
      'A gable roof needs a rectangular outline.',
    );
  });

  it('cleans the outline: either orientation, repeated points, a closing point, straight corners', () => {
    const plain = roofGeometry(rect(0, 0, 300, 100));
    const messy = roofGeometry([
      p(0, 0),
      p(0, 100),
      p(0, 100), // repeated
      p(150, 100), // on a straight line
      p(300, 100),
      p(300, 0),
      p(0, 0), // closing point
    ]);
    expect(messy.faces).toHaveLength(4);
    expect(messy.top).toBeCloseTo(plain.top, 9);
    expect(messy.ridges).toHaveLength(1);
    expect(isRectangle([p(0, 0), p(0, 2), p(3, 2), p(3, 0), p(0, 0)])).toBe(true);
    expect(roofGeometry([p(0, 0), p(0, 100), p(300, 100), p(300, 0)], 'gable').faces).toHaveLength(
      2,
    );
  });
});

describe('growRing (roof overhang)', () => {
  it('grows a rectangle with sharp corners; 0 keeps it', () => {
    const grown = growRing(rect(0, 0, 300, 100), 10);
    expect(Math.abs(signedArea(grown))).toBeCloseTo(320 * 120, 3);
    const xs = grown.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-10, 6);
    expect(growRing(rect(0, 0, 3, 2), 0)).toEqual(rect(0, 0, 3, 2));
  });
});
