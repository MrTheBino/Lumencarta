import { dropShadowFactor, type MapState, type ShadowStyle, type Sun } from '@lumencarta/core';

/**
 * The shadow style objects are drawn with: the map's, and while the moon or sun is on, the drop
 * shadows follow it (ADR-0023, Q-113): they fall in its direction, their distance times
 * `factor`. The same inputs give the same object, so caches keyed by identity keep working.
 */
export interface DrawnShadows extends ShadowStyle {
  readonly sun?: { readonly direction: number; readonly factor: number };
}

const memo = new WeakMap<ShadowStyle, WeakMap<Sun, DrawnShadows>>();

export function drawnShadows(map: Pick<MapState, 'shadows' | 'lighting'>): DrawnShadows {
  const sun = map.lighting.sun;
  if (!sun?.enabled) return map.shadows;
  let bySun = memo.get(map.shadows);
  if (!bySun) {
    bySun = new WeakMap();
    memo.set(map.shadows, bySun);
  }
  let drawn = bySun.get(sun);
  if (!drawn) {
    drawn = { ...map.shadows, sun: { direction: sun.direction, factor: dropShadowFactor(sun) } };
    bySun.set(sun, drawn);
  }
  return drawn;
}
