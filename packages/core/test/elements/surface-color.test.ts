import { describe, expect, it } from 'vitest';
import { cleanAdjust, cleanSurfaceColor, surfaceColorSchema } from '../../src';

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
