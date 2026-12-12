import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_GRADIENTS,
  cleanAdjust,
  cleanSurfaceColor,
  gradientColor,
  gradientSchema,
  namedGradientSchema,
  parseGradients,
  serializeGradients,
  sortedGradient,
  surfaceColorSchema,
  type GradientStop,
} from '../../src';

describe('surface colours', () => {
  it('are stored without zeros, default modes and modes without a tint', () => {
    expect(cleanSurfaceColor(undefined)).toBeUndefined();
    expect(cleanSurfaceColor(null)).toBeUndefined();
    expect(cleanSurfaceColor({ tintMode: 'recolor', adjust: { hue: 0 } })).toBeUndefined();
    expect(cleanSurfaceColor({ tint: 'ff0000', tintMode: 'multiply' })).toEqual({ tint: 'ff0000' });
    expect(cleanSurfaceColor({ tint: 'ff0000', tintMode: 'multiply' }, 'recolor')).toEqual({
      tint: 'ff0000',
      tintMode: 'multiply',
    });
    expect(cleanSurfaceColor({ adjust: { hue: 20, contrast: 0 } })).toEqual({
      adjust: { hue: 20 },
    });
    expect(cleanAdjust(null)).toBeUndefined();
  });

  it('refuse values out of range', () => {
    expect(surfaceColorSchema.safeParse({ adjust: { hue: 181 } }).success).toBe(false);
    expect(surfaceColorSchema.safeParse({ adjust: { contrast: 2 } }).success).toBe(false);
    expect(surfaceColorSchema.safeParse({ tint: 'red' }).success).toBe(false);
  });
});

const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => n.toString(16).padStart(6, '0'));
const gradient: fc.Arbitrary<GradientStop[]> = fc
  .uniqueArray(fc.integer({ min: 0, max: 100 }), { minLength: 2, maxLength: 8 })
  .chain((positions) =>
    fc.tuple(...positions.map((p) => hex.map((color) => ({ at: p / 100, color })))),
  );
const channels = (color: string) => [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));

describe('gradients (phase 18)', () => {
  it('property: exact at every stop, between its neighbours elsewhere, flat beyond the ends', () => {
    fc.assert(
      fc.property(gradient, fc.double({ min: 0, max: 1, noNaN: true }), (stops, v) => {
        const sorted = sortedGradient(stops);
        for (const s of sorted) expect(gradientColor(sorted, s.at)).toEqual(channels(s.color));
        const before = sorted.filter((s) => s.at <= v).at(-1) ?? sorted[0];
        const after = sorted.find((s) => s.at >= v) ?? sorted.at(-1);
        gradientColor(sorted, v).forEach((c, k) => {
          const a = channels(before?.color ?? '')[k] ?? 0;
          const b = channels(after?.color ?? '')[k] ?? 0;
          expect(c).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
          expect(c).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
        });
      }),
    );
  });

  it('are stored sorted, without a tint mode, and refuse a tint beside them', () => {
    const stops = [
      { at: 1, color: 'ffffff' },
      { at: 0, color: '000000' },
    ];
    expect(cleanSurfaceColor({ gradient: stops, tintMode: 'recolor', adjust: { hue: 0 } })).toEqual(
      { gradient: [stops[1], stops[0]] },
    );
    const refused = surfaceColorSchema.safeParse({ gradient: stops, tint: 'ff0000' });
    expect(refused.error?.issues[0]?.message).toMatch(/not both/);
    expect(gradientSchema.safeParse([stops[0]]).success).toBe(false);
    expect(gradientSchema.safeParse([stops[0], { at: 1, color: '00ff00' }]).success).toBe(false);
    expect(gradientSchema.safeParse(Array(9).fill(stops[0])).success).toBe(false);
  });

  it('the built-in ones are valid and have names of their own', () => {
    for (const g of BUILTIN_GRADIENTS) expect(namedGradientSchema.safeParse(g).success).toBe(true);
    expect(new Set(BUILTIN_GRADIENTS.map((g) => g.name)).size).toBe(BUILTIN_GRADIENTS.length);
  });

  it('property: files give back what was written', () => {
    const name = fc.string({ minLength: 1, maxLength: 60 }).filter((n) => n.trim() === n);
    fc.assert(
      fc.property(
        fc.array(fc.record({ name, stops: gradient.map(sortedGradient) }), {
          minLength: 1,
          maxLength: 4,
        }),
        (gradients) => {
          expect(parseGradients(serializeGradients(gradients))).toEqual({ ok: true, gradients });
        },
      ),
    );
  });

  it('damaged and foreign files give a clear message, never an error', () => {
    const message = (text: string) => {
      const r = parseGradients(text);
      return r.ok ? '' : r.message;
    };
    expect(message('')).toMatch(/not a gradient file/);
    expect(message('{"format":"lumencarta-map","version":1}')).toMatch(/not a gradient file/);
    expect(message('{"format":"lumencarta-gradients","version":9}')).toMatch(/newer Lumencarta/);
    expect(
      message(
        '{"format":"lumencarta-gradients","version":1,"gradients":[{"name":"A","stops":[]}]}',
      ),
    ).toMatch(/damaged at gradients\.0\.stops: A gradient needs at least 2 colours/);
    fc.assert(
      fc.property(fc.nat(400), fc.string({ maxLength: 5 }), (at, junk) => {
        const text = serializeGradients(BUILTIN_GRADIENTS);
        expect(() => parseGradients(text.slice(0, at) + junk + text.slice(at + 2))).not.toThrow();
      }),
    );
  });
});
