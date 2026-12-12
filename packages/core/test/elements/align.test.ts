import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ALIGN_MODES,
  alignMoves,
  distributeMoves,
  outerBox,
  rotatedBox,
  type AlignMode,
  type Box,
  type BoxedElement,
  type ElementMove,
} from '../../src';

const box = (id: string, x0: number, y0: number, w: number, h: number): BoxedElement => ({
  id,
  x0,
  y0,
  x1: x0 + w,
  y1: y0 + h,
});
const applied = (all: readonly BoxedElement[], moves: readonly ElementMove[]): BoxedElement[] =>
  all.map((b) => {
    const m = moves.find((x) => x.id === b.id);
    return m ? { ...b, x0: b.x0 + m.dx, x1: b.x1 + m.dx, y0: b.y0 + m.dy, y1: b.y1 + m.dy } : b;
  });
const LINE: Record<AlignMode, (b: Box) => number> = {
  left: (b) => b.x0,
  center: (b) => (b.x0 + b.x1) / 2,
  right: (b) => b.x1,
  top: (b) => b.y0,
  middle: (b) => (b.y0 + b.y1) / 2,
  bottom: (b) => b.y1,
};
const coord = fc.integer({ min: -5000, max: 5000 });
const size = fc.integer({ min: 0, max: 900 });
const boxes = fc
  .array(fc.tuple(coord, coord, size, size), { minLength: 3, maxLength: 8 })
  .map((all) => all.map(([x, y, w, h], i) => box(`b${String(i)}`, x, y, w, h)));

describe('aligning', () => {
  it('the box of a turned image touches its corners', () => {
    expect(rotatedBox(10, 20, 4, 2, 0)).toEqual({ x0: 8, y0: 19, x1: 12, y1: 21 });
    const turned = rotatedBox(10, 20, 4, 2, 90);
    expect(turned.x0).toBeCloseTo(9);
    expect(turned.y0).toBeCloseTo(18);
    expect(rotatedBox(0, 0, 2, 2, 45).x1).toBeCloseTo(Math.SQRT2);
  });

  it('property: every element ends on the line of the target; aligning again moves nothing', () => {
    fc.assert(
      fc.property(boxes, fc.constantFrom(...ALIGN_MODES), fc.boolean(), (all, mode, toFirst) => {
        const target: Box = toFirst && all[0] ? all[0] : outerBox(all);
        const moves = alignMoves(all, mode, target);
        const after = applied(all, moves);
        const worst = Math.max(...after.map((b) => Math.abs(LINE[mode](b) - LINE[mode](target))));
        expect(worst).toBeLessThan(1e-6);
        expect(alignMoves(after, mode, target)).toEqual([]);
        // Only one direction changes.
        const across = ['left', 'center', 'right'].includes(mode);
        expect(moves.every((m) => (across ? m.dy : m.dx) === 0)).toBe(true);
      }),
    );
  });

  it('property: equal gaps in the order of the centres; the ends stay', () => {
    fc.assert(
      fc.property(boxes, (all) => {
        const order = (list: readonly BoxedElement[]) =>
          [...list].sort((a, b) => a.x0 + a.x1 - (b.x0 + b.x1));
        const before = order(all);
        const after = applied(all, distributeMoves(all, 'horizontal'));
        const sorted = before.map((b) => after.find((a) => a.id === b.id) ?? b);
        const gaps = sorted.slice(1).map((b, i) => b.x0 - (sorted[i]?.x1 ?? 0));
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-6);
        expect(sorted[0]).toEqual(before[0]);
        expect(Math.abs((sorted.at(-1)?.x0 ?? 0) - (before.at(-1)?.x0 ?? 0))).toBeLessThan(1e-6);
      }),
    );
  });

  it('spreads vertically, and needs three elements', () => {
    const all = [box('a', 0, 0, 10, 10), box('b', 5, 12, 10, 10), box('c', 0, 50, 10, 10)];
    expect(distributeMoves(all, 'vertical')).toEqual([{ id: 'b', dx: 0, dy: 13 }]);
    expect(distributeMoves(all.slice(0, 2), 'vertical')).toEqual([]);
  });
});
