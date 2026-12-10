import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  gradeColor,
  LOOK_PRESET_NAMES,
  LOOK_PRESETS,
  lookSchema,
  NEUTRAL_LOOK,
  presetOf,
} from '../../src/model/look';

const centre = { x: 0.5, y: 0.5 };
const channel = fc.integer({ min: 0, max: 255 }).map((v) => v / 255);
const rgb = fc.tuple(channel, channel, channel);
const close = (a: readonly number[], b: readonly number[], eps = 1e-9) =>
  a.every((v, i) => Math.abs(v - (b[i] ?? NaN)) <= eps);

describe('gradeColor (ADR-0021)', () => {
  it('property: the neutral look changes no colour anywhere', () => {
    fc.assert(
      fc.property(rgb, channel, channel, (c, x, y) => {
        expect(close(gradeColor(c, NEUTRAL_LOOK, { x, y }, 1.5), c)).toBe(true);
      }),
    );
  });

  it('property: every preset gives colours in 0…1', () => {
    fc.assert(
      fc.property(rgb, channel, channel, fc.constantFrom(...LOOK_PRESET_NAMES), (c, x, y, n) => {
        for (const v of gradeColor(c, LOOK_PRESETS[n], { x, y }, 1.5)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it('exposure doubles per stop, saturation 0 makes grey, contrast spreads around mid grey', () => {
    expect(
      close(
        gradeColor([0.2, 0.1, 0.05], { ...NEUTRAL_LOOK, exposure: 1 }, centre, 1),
        [0.4, 0.2, 0.1],
      ),
    ).toBe(true);
    const grey = gradeColor([0.8, 0.2, 0.1], { ...NEUTRAL_LOOK, saturation: 0 }, centre, 1);
    expect(grey[0]).toBeCloseTo(grey[1], 12);
    expect(grey[1]).toBeCloseTo(grey[2], 12);
    const c = gradeColor([0.25, 0.5, 0.75], { ...NEUTRAL_LOOK, contrast: 2 }, centre, 1);
    expect(close(c, [0, 0.5, 1])).toBe(true);
  });

  it('saturation acts on darks and mid tones; lights keep their colour', () => {
    const look = { ...NEUTRAL_LOOK, saturation: 0 };
    const spread = (c: readonly number[]) => Math.max(...c) - Math.min(...c);
    const dark = gradeColor([0.4, 0.15, 0.05], look, centre, 1);
    expect(spread(dark)).toBeCloseTo(0, 12); // grey
    const light = gradeColor([1, 0.95, 0.9], look, centre, 1);
    expect(spread(light)).toBeGreaterThan(0.95 * 0.1); // near white: keeps ≥ 95 % of its colour
  });

  it('split toning shifts darks towards the shadow colour and lights towards the highlight colour', () => {
    const look = {
      ...NEUTRAL_LOOK,
      shadows: { color: '3050c0', strength: 1 },
      highlights: { color: 'ffa040', strength: 1 },
    };
    const dark = gradeColor([0.1, 0.1, 0.1], look, centre, 1);
    expect(dark[2]).toBeGreaterThan(dark[0]); // bluish
    const light = gradeColor([0.85, 0.85, 0.85], look, centre, 1);
    expect(light[0]).toBeGreaterThan(light[2]); // warm
    const mid = gradeColor([0.5, 0.5, 0.5], { ...look, balance: 0 }, centre, 1);
    expect(close(mid, [0.5, 0.5, 0.5], 0.02)).toBe(true); // the split itself stays nearly neutral
  });

  it('the vignette darkens the corners, not the centre', () => {
    const look = { ...NEUTRAL_LOOK, vignette: { strength: 0.5, size: 0.3, softness: 0.5 } };
    expect(gradeColor([0.6, 0.6, 0.6], look, centre, 1.5)).toEqual([0.6, 0.6, 0.6]);
    const corner = gradeColor([0.6, 0.6, 0.6], look, { x: 0, y: 1 }, 1.5);
    expect(corner[0]).toBeCloseTo(0.3, 12);
  });

  it('presets are valid looks, and presetOf finds them by their values', () => {
    for (const name of LOOK_PRESET_NAMES) {
      expect(lookSchema.safeParse(LOOK_PRESETS[name]).success).toBe(true);
      expect(presetOf(LOOK_PRESETS[name])).toBe(name);
    }
    expect(presetOf({ ...LOOK_PRESETS.gloom, exposure: 0.3 })).toBeUndefined();
  });
});
