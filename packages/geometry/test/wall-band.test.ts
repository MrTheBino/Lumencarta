import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cleanPolyline, wallBand, type WallBand } from '../src/wall-band';

function triangles(band: WallBand): [number, number, number, number, number, number][] {
  const out: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < band.indices.length; i += 3) {
    const [a, b, c] = [band.indices[i] ?? 0, band.indices[i + 1] ?? 0, band.indices[i + 2] ?? 0];
    const p = (k: number) => [band.positions[2 * k] ?? 0, band.positions[2 * k + 1] ?? 0] as const;
    out.push([...p(a), ...p(b), ...p(c)]);
  }
  return out;
}
const area = ([ax, ay, bx, by, cx, cy]: number[]) =>
  ((bx ?? 0) - (ax ?? 0)) * ((cy ?? 0) - (ay ?? 0)) -
  ((cx ?? 0) - (ax ?? 0)) * ((by ?? 0) - (ay ?? 0));
const totalArea = (band: WallBand) =>
  triangles(band).reduce((s, t) => s + Math.abs(area(t)) / 2, 0);

describe('wallBand', () => {
  it('a straight wall is a rectangle of length × thickness with u running 1:1 along it', () => {
    const band = wallBand(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      false,
      { thickness: 10 },
    );
    expect(band.length).toBe(100);
    expect(totalArea(band)).toBeCloseTo(1000, 6);
    expect(Math.max(...band.uvs.filter((_, i) => i % 2 === 0))).toBe(100);
    expect(band.caps).toEqual([
      { at: { x: 0, y: 0 }, outward: { x: -1, y: -0 } },
      { at: { x: 100, y: 0 }, outward: { x: 1, y: 0 } },
    ]);
    // left of the walking direction (y down: up on screen) has v = 0
    const leftVertex = band.positions.findIndex((v, i) => i % 2 === 1 && v === -5);
    expect(band.uvs[leftVertex]).toBe(0);
  });

  it('bevels the outer corner of a right angle: band area = 2 × length × thickness − overlap + bevel triangle', () => {
    const band = wallBand(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      false,
      { thickness: 10 },
    );
    // Inner corner joined at the offset intersection; each arm is 100 long.
    // Two straight parts of 95 × 10, the 10 × 10 corner square, minus the bevelled 5 × 5 / 2
    // triangle (Q-038: the old value 2 × 975 + 12.5 left out two slivers at the corner).
    expect(totalArea(band)).toBeCloseTo(2 * 950 + 100 - 12.5, 6);
  });

  it('frame: the mitred shape without a wedge; the texture runs on along each side', () => {
    const corner = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const frame = wallBand(corner, false, { thickness: 10, join: 'frame' });
    expect(totalArea(frame)).toBeCloseTo(2000, 6);
    expect(totalArea(frame)).toBeCloseTo(
      totalArea(wallBand(corner, false, { thickness: 10, join: 'mitre' })),
      6,
    );
    expect(triangles(frame)).toHaveLength(4); // two sides, nothing between them
    const us = frame.uvs.filter((_, i) => i % 2 === 0);
    // The first side ends at 95 and 105 around the corner at 100, the second starts there.
    expect([...us].sort((x, y) => x - y)).toEqual([0, 0, 95, 95, 105, 105, 200, 200]);
    // A very acute corner has no usable diagonal: a wedge closes it, as for the other joins.
    const acute = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 4 },
    ];
    expect(wallBand(acute, false, { thickness: 10, join: 'frame' })).toEqual(
      wallBand(acute, false, { thickness: 10, join: 'mitre' }),
    );
  });

  it('keeps the texture perpendicular: u of every quad vertex is its projection onto its segment', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 30, y: 60 },
    ];
    const band = wallBand(pts, false, { thickness: 10 });
    // The segment quads are the last 4 vertices per segment (left start, right start, right end, left end).
    const segCount = pts.length - 1;
    const first = band.positions.length / 2 - 4 * segCount;
    let start = 0;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i] ?? { x: 0, y: 0 };
      const b = pts[i + 1] ?? { x: 0, y: 0 };
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      for (let k = 0; k < 4; k++) {
        const v = first + 4 * i + k;
        const x = band.positions[2 * v] ?? 0;
        const y = band.positions[2 * v + 1] ?? 0;
        expect(band.uvs[2 * v]).toBeCloseTo(start + (x - a.x) * d.x + (y - a.y) * d.y, 9);
      }
      start += len;
    }
  });

  it('mitres the outer corner when asked', () => {
    const band = wallBand(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      false,
      { thickness: 10, join: 'mitre' },
    );
    expect(totalArea(band)).toBeCloseTo(2 * 950 + 100, 6); // full 10 × 10 corner square (Q-038)
  });

  it('falls back to a bevel when the mitre would be too long', () => {
    const sharp = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 10 },
    ];
    const mitre = wallBand(sharp, false, { thickness: 10, join: 'mitre', mitreLimit: 2 });
    const bevel = wallBand(sharp, false, { thickness: 10 });
    expect(totalArea(mitre)).toBeCloseTo(totalArea(bevel), 6);
  });

  it('closed walls have no caps and join the last segment to the first', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const band = wallBand(square, true, { thickness: 10 });
    expect(band.caps).toEqual([]);
    expect(band.length).toBe(400);
    // Ring 110² − 90² minus four bevelled 5 × 5 / 2 corners (Q-038).
    expect(totalArea(band)).toBeCloseTo(110 * 110 - 90 * 90 - 4 * 12.5, 6);
  });

  it('ignores duplicate points (DungeonDraft stores some) and degenerate input', () => {
    expect(
      cleanPolyline(
        [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
          { x: 5, y: 0 },
          { x: 0, y: 0 },
        ],
        true,
      ),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
    ]);
    expect(wallBand([{ x: 1, y: 1 }], false, { thickness: 10 }).indices).toEqual([]);
    expect(
      wallBand(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        false,
        { thickness: 0 },
      ).indices,
    ).toEqual([]);
    const dup = wallBand(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
      ],
      false,
      { thickness: 10 },
    );
    expect(totalArea(dup)).toBeCloseTo(1000, 6);
  });
});

describe('wallBand – properties', () => {
  // Polylines whose segments are at least 3 × thickness long and turn by at most 160°.
  const polyline = fc
    .tuple(
      fc.array(
        fc.record({
          len: fc.integer({ min: 30, max: 300 }),
          turn: fc.integer({ min: -160, max: 160 }),
        }),
        { minLength: 1, maxLength: 8 },
      ),
      fc.integer({ min: 0, max: 359 }),
    )
    .map(([steps, start]) => {
      let angle = (start * Math.PI) / 180;
      const pts = [{ x: 0, y: 0 }];
      for (const s of steps) {
        angle += (s.turn * Math.PI) / 180;
        const last = pts.at(-1) ?? { x: 0, y: 0 };
        pts.push({ x: last.x + s.len * Math.cos(angle), y: last.y + s.len * Math.sin(angle) });
      }
      return pts;
    });

  it('produces no degenerate triangles and no NaN, with any join', () => {
    fc.assert(
      fc.property(polyline, fc.constantFrom('bevel' as const, 'mitre' as const), (pts, join) => {
        const band = wallBand(pts, false, { thickness: 10, join });
        expect(band.positions.every(Number.isFinite)).toBe(true);
        expect(band.uvs.every(Number.isFinite)).toBe(true);
        for (const t of triangles(band)) expect(Math.abs(area(t))).toBeGreaterThan(1e-6);
      }),
      { numRuns: 500 },
    );
  });

  it('covers at least length × thickness minus the inner-corner overlap and u ends at the total length', () => {
    fc.assert(
      fc.property(polyline, (pts) => {
        const band = wallBand(pts, false, { thickness: 10 });
        expect(Math.max(...band.uvs.filter((_, i) => i % 2 === 0))).toBeCloseTo(band.length, 6);
        expect(totalArea(band)).toBeGreaterThan(band.length * 10 * 0.5);
      }),
      { numRuns: 500 },
    );
  });
});
