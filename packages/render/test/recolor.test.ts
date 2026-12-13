import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SurfaceColor } from '@lumencarta/core';
import { recolorKey, recolorOf, recolorPixels, type ColorableLimits } from '../src/recolor';
import { referencePixels } from './recolor-reference';

const LIMITS: ColorableLimits = { minRedness: 0.1, minSaturation: 0, redTolerance: 0.04 };
const apply = (
  rgb: readonly number[],
  color: SurfaceColor,
  limits?: ColorableLimits,
  mode: 'recolor' | 'multiply' = 'multiply',
): number[] => {
  const px = Uint8ClampedArray.from([...rgb, 255]);
  const c = recolorOf(color, mode);
  if (!c) throw new Error('nothing to apply');
  recolorPixels(px, c, limits);
  return [...px.slice(0, 3)];
};
const adjust = (a: NonNullable<SurfaceColor['adjust']>): SurfaceColor => ({ adjust: a });
const byte = fc.integer({ min: 0, max: 255 });
const unit = fc.double({ min: -1, max: 1, noNaN: true });

describe('recolouring', () => {
  it('is nothing without tint and changes, also when every change is 0', () => {
    expect(recolorOf(undefined, 'recolor')).toBeNull();
    expect(
      recolorOf({ tintMode: 'recolor', adjust: { hue: 0, contrast: 0 } }, 'multiply'),
    ).toBeNull();
  });

  it('a tint takes only the colourable part of a colourable image', () => {
    const blue = { tint: '3c6eb4' };
    expect(apply([200, 0, 0], blue, LIMITS)).toEqual([47, 86, 141]); // red × tint
    expect(apply([140, 92, 50], blue, LIMITS)).toEqual([140, 92, 50]); // wood stays
    // The same colour fits the rule, but the image is not colourable.
    expect(apply([150, 80, 76], blue, LIMITS)).not.toEqual([150, 80, 76]);
    expect(apply([150, 80, 76], blue)).toEqual([35, 35, 54]); // all of it, multiplied
  });

  it('on other images a tint replaces the colours or keeps them visible', () => {
    expect(apply([196, 140, 72], { tint: '6b3834' }, undefined, 'recolor')).toEqual([82, 43, 40]);
    expect(apply([196, 140, 72], { tint: '6b3834', tintMode: 'multiply' })).toEqual([82, 31, 15]);
  });

  it('changes leave the tinted part alone and reach the rest', () => {
    const color = { tint: '3c6eb4', adjust: { brightness: -0.5 } };
    expect(apply([200, 0, 0], color, LIMITS)).toEqual([47, 86, 141]);
    expect(apply([140, 92, 50], color, LIMITS)).toEqual([70, 46, 25]);
  });

  it('hue, saturation, brightness and contrast at their ends', () => {
    expect(apply([255, 0, 0], adjust({ hue: 120 }))).toEqual([0, 255, 0]);
    expect(apply([200, 100, 50], adjust({ saturation: -1 }))).toEqual([118, 118, 118]);
    expect(apply([200, 100, 50], adjust({ brightness: -1 }))).toEqual([0, 0, 0]);
    expect(apply([200, 100, 50], adjust({ brightness: 1 }))).toEqual([255, 255, 255]);
    expect(apply([200, 100, 50], adjust({ contrast: -1 }))).toEqual([128, 128, 128]);
    expect(apply([200, 100, 50], adjust({ contrast: 1 }))).toEqual([255, 45, 0]);
  });

  it('property: greys keep no colour from hue and saturation; alpha and empty pixels stay', () => {
    fc.assert(
      fc.property(byte, fc.integer({ min: -180, max: 180 }), unit, byte, (v, hue, s, a) => {
        const c = recolorOf({ adjust: { hue, saturation: s } }, 'multiply');
        fc.pre(c !== null);
        const px = Uint8ClampedArray.from([v, v, v, a, 9, 8, 7, 0]);
        recolorPixels(px, c);
        const worst = Math.max(...[0, 1, 2].map((k) => Math.abs((px[k] ?? 0) - v)));
        expect(worst).toBeLessThanOrEqual(1);
        expect([...px.slice(3)]).toEqual([a, 9, 8, 7, 0]);
      }),
    );
  });

  it('a gradient gives every brightness its colour, after the changes', () => {
    const gradient = [
      { at: 0, color: '000000' },
      { at: 0.5, color: 'ff0000' },
      { at: 1, color: 'ffffff' },
    ];
    expect(apply([0, 0, 0], { gradient })).toEqual([0, 0, 0]);
    expect(apply([255, 255, 255], { gradient })).toEqual([255, 255, 255]);
    expect(apply([51, 51, 51], { gradient })).toEqual([102, 0, 0]); // 0.2 of 0.5
    // Brightness as the eye sees it: pure green is much brighter than pure blue.
    expect(apply([0, 0, 255], { gradient })).toEqual([37, 0, 0]);
    expect(apply([0, 255, 0], { gradient })).toEqual([255, 110, 110]);
    expect(apply([51, 51, 51], { gradient, adjust: { brightness: -1 } })).toEqual([0, 0, 0]);
    // A two-colour gradient from black to white leaves greys as they are.
    const plain = [
      { at: 0, color: '000000' },
      { at: 1, color: 'ffffff' },
    ];
    for (const v of [0, 1, 77, 200, 255])
      expect(apply([v, v, v], { gradient: plain })).toEqual([v, v, v]);
  });

  it('a gradient takes only the colourable part of a colourable image', () => {
    const gradient = [
      { at: 0, color: '000000' },
      { at: 1, color: '00ff00' },
    ];
    expect(apply([200, 0, 0], { gradient }, LIMITS)).toEqual([0, 200, 0]); // by its red channel
    expect(apply([140, 92, 50], { gradient }, LIMITS)).toEqual([140, 92, 50]);
  });

  it('changes colours under alpha 0 only when asked to (terrain)', () => {
    const c = recolorOf({ tint: '000000' }, 'multiply');
    if (!c) throw new Error('nothing to apply');
    const px = Uint8ClampedArray.from([9, 8, 7, 0]);
    recolorPixels(px, c);
    expect([...px]).toEqual([9, 8, 7, 0]);
    recolorPixels(px, c, undefined, true);
    expect([...px]).toEqual([0, 0, 0, 0]);
  });

  it('one key per look: the mode counts only with a tint', () => {
    const key = (c: SurfaceColor) => {
      const r = recolorOf(c, 'multiply');
      return r && recolorKey(r);
    };
    expect(key({ adjust: { hue: 5 }, tintMode: 'recolor' })).toBe(key({ adjust: { hue: 5 } }));
    expect(key({ tint: 'ff0000', tintMode: 'recolor' })).not.toBe(key({ tint: 'ff0000' }));
    expect(key({ adjust: { hue: 5 } })).not.toBe(key({ adjust: { contrast: 0.5 } }));
  });

  describe('compared with the plain way it was written first (phase 19)', () => {
    const channel = fc.oneof(byte, fc.constantFrom(0, 1, 254, 255));
    // Reds with nearly equal green and blue lie at the limit of "colourable".
    const reddish = fc
      .tuple(byte, byte, fc.integer({ min: -12, max: 12 }), channel)
      .map(([r, g, d, a]) => [r, g, Math.min(255, Math.max(0, g + d)), a]);
    const pixels = fc
      .array(fc.oneof(fc.tuple(channel, channel, channel, channel), reddish), {
        minLength: 1,
        maxLength: 40,
      })
      .map((p) => Uint8ClampedArray.from(p.flat()));
    const value = fc.oneof(unit, fc.constantFrom(-1, 0, 1), fc.constant(undefined));
    const hex = fc
      .tuple(byte, byte, byte)
      .map((c) => c.map((v) => v.toString(16).padStart(2, '0')).join(''));
    const gradient = fc
      .uniqueArray(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 2, maxLength: 8 })
      .chain((at) =>
        fc
          .tuple(...at.map(() => hex))
          .map((colors) =>
            [...at].sort((a, b) => a - b).map((v, i) => ({ at: v, color: colors[i] ?? '000000' })),
          ),
      );
    const color = fc.record({
      adjust: fc.record({
        hue: fc.oneof(fc.double({ min: -180, max: 180, noNaN: true }), fc.constant(0)),
        saturation: value,
        brightness: value,
        contrast: value,
      }),
      paint: fc.oneof(
        fc.constant({}),
        hex.map((tint) => ({ tint })),
        gradient.map((g) => ({ gradient: g })),
      ),
      mode: fc.constantFrom('recolor' as const, 'multiply' as const),
    });
    const limits = fc.oneof(
      fc.constant(undefined),
      fc.constant(LIMITS),
      fc.record({
        minRedness: fc.double({ min: 0, max: 1, noNaN: true }),
        minSaturation: fc.double({ min: 0, max: 1, noNaN: true }),
        redTolerance: fc.double({ min: 0, max: 1, noNaN: true }),
      }),
    );

    it('property: every byte is the same', () => {
      fc.assert(
        fc.property(pixels, color, limits, fc.boolean(), (px, c, l, seeThrough) => {
          const recolor = recolorOf({ ...c.paint, adjust: c.adjust }, c.mode);
          fc.pre(recolor !== null);
          const expected = px.slice();
          referencePixels(expected, recolor, l, seeThrough);
          recolorPixels(px, recolor, l, seeThrough);
          expect([...px]).toEqual([...expected]);
        }),
        { numRuns: 3000 },
      );
    });

    it('is several times faster', () => {
      // Both run here in turn, so a busy machine slows both alike.
      const px = Uint8ClampedArray.from({ length: 800_000 }, (_, i) => (i * 7919) % 256);
      const c = recolorOf(
        { tint: '3c6eb4', adjust: { hue: 30, saturation: -0.2, brightness: 0.1, contrast: 0.2 } },
        'recolor',
      );
      if (!c) throw new Error('nothing to apply');
      const time = (apply: typeof recolorPixels) => {
        const copy = px.slice();
        const start = performance.now();
        apply(copy, c);
        return performance.now() - start;
      };
      // The best of five rounds: a pause of the machine in one of them does not count.
      let before = Infinity;
      let now = Infinity;
      for (let round = 0; round < 5; round++) {
        before = Math.min(before, time(referencePixels));
        now = Math.min(now, time(recolorPixels));
      }
      expect(now, `${now.toFixed(0)} ms instead of ${before.toFixed(0)} ms`).toBeLessThan(
        before / 2,
      );
    });
  });
});
