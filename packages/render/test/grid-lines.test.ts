import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeGridLines } from '../src/grid-lines';

describe('computeGridLines', () => {
  it('draws borders and inner lines for a 2×1 grid', () => {
    expect(computeGridLines({ widthCells: 2, heightCells: 1, cellSize: 10 })).toEqual([
      { x1: 0, y1: 0, x2: 0, y2: 10 },
      { x1: 10, y1: 0, x2: 10, y2: 10 },
      { x1: 20, y1: 0, x2: 20, y2: 10 },
      { x1: 0, y1: 0, x2: 20, y2: 0 },
      { x1: 0, y1: 10, x2: 20, y2: 10 },
    ]);
  });

  it.each([
    { widthCells: 0, heightCells: 1, cellSize: 10 },
    { widthCells: 1.5, heightCells: 1, cellSize: 10 },
    { widthCells: 1, heightCells: -1, cellSize: 10 },
    { widthCells: 1, heightCells: 1, cellSize: 0 },
    { widthCells: 1, heightCells: 1, cellSize: Number.NaN },
  ])('rejects invalid spec %o with a clear error', (spec) => {
    expect(() => computeGridLines(spec)).toThrow(RangeError);
  });

  it('property: one line per cell edge, all axis-aligned and inside the map', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 1, max: 200 }),
        fc.double({ min: 1, max: 500, noNaN: true }),
        (widthCells, heightCells, cellSize) => {
          const lines = computeGridLines({ widthCells, heightCells, cellSize });
          const width = widthCells * cellSize;
          const height = heightCells * cellSize;
          expect(lines).toHaveLength(widthCells + 1 + heightCells + 1);
          for (const l of lines) {
            expect(l.x1 === l.x2 || l.y1 === l.y2).toBe(true);
            for (const x of [l.x1, l.x2]) expect(x >= 0 && x <= width).toBe(true);
            for (const y of [l.y1, l.y2]) expect(y >= 0 && y <= height).toBe(true);
          }
        },
      ),
    );
  });
});
