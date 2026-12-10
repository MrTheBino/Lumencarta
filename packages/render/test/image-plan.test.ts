import fc from 'fast-check';
import { unpremultiply } from '../src/map-image';
import { describe, expect, it } from 'vitest';
import { blitTile, exportImageSize, planImageBands } from '../src/image-plan';

describe('image plan', () => {
  it('computes the output size from cells and pixels per grid', () => {
    expect(exportImageSize({ widthCells: 12, heightCells: 8 }, 256)).toEqual({
      width: 3072,
      height: 2048,
    });
    expect(exportImageSize({ widthCells: 3, heightCells: 3 }, 70.5)).toEqual({
      width: 212,
      height: 212,
    });
  });

  it('covers every pixel exactly once, within the tile and memory limits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 16, max: 300 }),
        fc.integer({ min: 4, max: 400_000 }),
        (width, height, maxTile, maxBandBytes) => {
          const bands = planImageBands({ width, height }, maxTile, maxBandBytes);
          let y = 0;
          let area = 0;
          for (const band of bands) {
            expect(band.y).toBe(y);
            expect(band.height).toBeLessThanOrEqual(maxTile);
            if (band.height > 1) expect(width * band.height * 4).toBeLessThanOrEqual(maxBandBytes);
            let x = 0;
            for (const tile of band.tiles) {
              expect([tile.x, tile.y, tile.height]).toEqual([x, band.y, band.height]);
              expect(tile.width).toBeLessThanOrEqual(maxTile);
              x += tile.width;
              area += tile.width * tile.height;
            }
            expect(x).toBe(width);
            y += band.height;
          }
          expect(y).toBe(height);
          expect(area).toBe(width * height);
        },
      ),
      { numRuns: 100 },
    );
    expect(() => planImageBands({ width: 1, height: 1 }, 0, 100)).toThrow();
  });

  it('places tile rows at their position in the band', () => {
    const band = new Uint8Array(4 * 3 * 4);
    const tile = { x: 1, y: 10, width: 2, height: 2 };
    blitTile(band, 4, tile, 9, new Uint8Array([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]));
    const px = (x: number, y: number) => band[(y * 4 + x) * 4];
    expect([px(0, 1), px(1, 1), px(2, 1), px(3, 1)]).toEqual([0, 1, 2, 0]);
    expect([px(1, 2), px(2, 2), px(1, 0)]).toEqual([3, 4, 0]);
  });
});

describe('unpremultiply', () => {
  it('turns premultiplied colours into straight ones; opaque and empty pixels stay', () => {
    const px = Uint8Array.from([100, 50, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0]);
    unpremultiply(px);
    expect(Array.from(px)).toEqual([199, 100, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0]);
  });
});
