import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { textPieces, textResolution } from '../src/text-pieces';

describe('textPieces', () => {
  it('covers a small text with one piece of whole pixels', () => {
    expect(textPieces({ x0: 10.4, y0: -3.2, x1: 60.1, y1: 20 }, null)).toEqual([
      { x: 10, y: -4, width: 51, height: 24 },
    ]);
  });

  it('a huge text costs only what is seen of it', () => {
    const huge = { x0: 0, y0: 0, x1: 1e6, y1: 1e5 };
    const pieces = textPieces(huge, { x0: 5000, y0: 5000, x1: 7000, y1: 6000 }, 1024);
    expect(pieces.length).toBeLessThanOrEqual(9);
    expect(textPieces(huge, { x0: -50, y0: 0, x1: -1, y1: 9 })).toEqual([]);
    expect(textPieces(huge, { x0: 0, y0: 1e5 + 1, x1: 9, y1: 2e5 })).toEqual([]);
  });

  it('property: every seen pixel of the text lies in exactly one piece, the same for every view', () => {
    const n = fc.integer({ min: -60, max: 160 });
    fc.assert(
      fc.property(
        n,
        n,
        n,
        n,
        n,
        n,
        fc.integer({ min: 1, max: 40 }),
        (a, b, c, d, px, py, piece) => {
          const text = { x0: a + 0.3, y0: b + 0.7, x1: a + 30.2, y1: b + 45.9 };
          const visible = { x0: c, y0: d, x1: c + 50, y1: d + 35 };
          const all = new Set(textPieces(text, null, piece).map((q) => JSON.stringify(q)));
          const seen = textPieces(text, visible, piece);
          expect(seen.filter((q) => !all.has(JSON.stringify(q)))).toEqual([]);
          const inside = (x0: number, y0: number, x1: number, y1: number) =>
            px >= x0 && px < x1 && py >= y0 && py < y1;
          if (
            inside(
              Math.floor(text.x0),
              Math.floor(text.y0),
              Math.ceil(text.x1),
              Math.ceil(text.y1),
            ) &&
            inside(visible.x0, visible.y0, visible.x1, visible.y1)
          )
            expect(
              seen.filter((p) => inside(p.x, p.y, p.x + p.width, p.y + p.height)),
            ).toHaveLength(1);
        },
      ),
      { numRuns: 1000 },
    );
  });
});

describe('textResolution', () => {
  it('is the next step up: never enlarged, never more than √2 too fine', () => {
    expect([0.5, 1, 2, 4].map(textResolution)).toEqual([0.5, 1, 2, 4]);
    fc.assert(
      fc.property(fc.double({ min: 0.02, max: 16, noNaN: true }), (zoom) => {
        const r = textResolution(zoom);
        expect(r).toBeGreaterThanOrEqual(zoom * (1 - 1e-6));
        expect(r).toBeLessThan(zoom * Math.SQRT2 * (1 + 1e-6));
      }),
    );
  });
});
