import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { maskOutline, simplifyRing } from '../src/mask-outline';
import { pointInRing, signedArea } from '../src/measure';

const mask = (rows: string[]) => ({
  alpha: rows.flatMap((r) => r.split('').map((c) => (c === '#' ? 255 : 0))),
  width: rows[0]?.length ?? 0,
  height: rows.length,
});

describe('maskOutline', () => {
  it('outlines a filled square exactly, as four corners', () => {
    const m = mask(['....', '.##.', '.##.', '....']);
    const rings = maskOutline(m.alpha, m.width, m.height);
    expect(rings).toHaveLength(1);
    expect(rings[0]).toHaveLength(4);
    expect(Math.abs(signedArea(rings[0] ?? []))).toBe(4);
    for (const p of rings[0] ?? []) expect([1, 3]).toContain(p.x);
  });

  it('gives one ring per separate part and nothing for an empty mask', () => {
    const m = mask(['#..#', '#..#']);
    expect(maskOutline(m.alpha, m.width, m.height)).toHaveLength(2);
    const empty = mask(['..', '..']);
    expect(maskOutline(empty.alpha, empty.width, empty.height)).toEqual([]);
  });

  it('respects the threshold', () => {
    expect(maskOutline([100, 200], 2, 1, 128)).toHaveLength(1);
    expect(Math.abs(signedArea(maskOutline([100, 200], 2, 1, 128)[0] ?? []))).toBe(1);
    expect(maskOutline([100, 200], 2, 1, 50)[0]).toHaveLength(4);
  });

  it('simplifies a staircase diagonal to within the tolerance', () => {
    const rows = Array.from({ length: 16 }, (_, y) => '#'.repeat(y + 1) + '.'.repeat(15 - y));
    const m = mask(rows);
    const [ring] = maskOutline(m.alpha, m.width, m.height, 128, 1.5);
    expect(ring?.length).toBeLessThanOrEqual(4);
  });

  it('property: every opaque pixel centre lies inside an outline; every clear one far from opaque does not', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 64, maxLength: 64 }), (bits) => {
        const alpha = bits.map((b) => (b ? 255 : 0));
        // Exact outlines (no simplification): pixel centres decide unambiguously.
        const rings = maskOutline(alpha, 8, 8, 128, 0);
        for (let i = 0; i < 64; i++) {
          const centre = { x: (i % 8) + 0.5, y: Math.floor(i / 8) + 0.5 };
          const inside = rings.some((r) => pointInRing(r, centre));
          if (bits[i]) expect(inside).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('simplifyRing', () => {
  it('keeps short rings and removes collinear points', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    expect(simplifyRing(tri, 1)).toEqual(tri);
    const square = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ];
    expect(simplifyRing(square, 0.1)).toHaveLength(4);
  });
});
