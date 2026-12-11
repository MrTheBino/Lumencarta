import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { exportImageSize } from '@lumencarta/render';
import { IMAGE_SIZES, PIXELS_PER_GRID, pixelsPerGridFor } from '../src/editor/export-size';

describe('pixelsPerGridFor (UI-20)', () => {
  it('gives the largest whole pixels per cell that fit the longest side', () => {
    // 30 × 20 cells at most 4096 px: 136 px per cell, 4080 × 2720.
    expect(pixelsPerGridFor({ widthCells: 30, heightCells: 20 }, 4096)).toBe(136);
    expect(pixelsPerGridFor({ widthCells: 20, heightCells: 40 }, 2048)).toBe(51);
    expect(pixelsPerGridFor({ widthCells: 4, heightCells: 4 }, 16384)).toBe(PIXELS_PER_GRID.max);
    expect(pixelsPerGridFor({ widthCells: 1000, heightCells: 10 }, 2048)).toBe(PIXELS_PER_GRID.min);
  });

  it('property: the image fits, and one pixel more per cell would not (within the field limits)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 400 }),
        fc.integer({ min: 1, max: 400 }),
        fc.constantFrom(...IMAGE_SIZES.map((s) => s.maxSide)),
        (widthCells, heightCells, maxSide) => {
          const map = { widthCells, heightCells };
          const ppg = pixelsPerGridFor(map, maxSide);
          expect(Number.isInteger(ppg)).toBe(true);
          expect(ppg).toBeGreaterThanOrEqual(PIXELS_PER_GRID.min);
          expect(ppg).toBeLessThanOrEqual(PIXELS_PER_GRID.max);
          const size = exportImageSize(map, ppg);
          if (ppg > PIXELS_PER_GRID.min)
            expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(maxSide);
          if (ppg < PIXELS_PER_GRID.max) {
            const more = exportImageSize(map, ppg + 1);
            expect(Math.max(more.width, more.height)).toBeGreaterThan(maxSide);
          }
        },
      ),
    );
  });
});
