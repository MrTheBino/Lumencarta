import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isAssetElement } from '../../src/elements/asset';
import { DEFAULT_LIGHTING } from '../../src/model/factory';
import {
  defaultObjectHeight,
  dropShadowFactor,
  objectHeight,
  shadowLengthCells,
  SUN_PRESETS,
} from '../../src/model/sun';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

describe('map.setSun (ADR-0023)', () => {
  it('a preset sets the sun and the ambient light together; undo removes both exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'map.setSun', { preset: 'moon' });
    expect(r.after.lighting).toEqual({
      ...DEFAULT_LIGHTING,
      ambient: SUN_PRESETS.moon.ambient,
      sun: SUN_PRESETS.moon.sun,
    });
    expect(r.undone).toEqual(before);
    expect(r.undone.lighting).not.toHaveProperty('sun');
  });

  it('single values change the current sun; values without a sun switch on the moon values', () => {
    const moon = run(freshMap(), 'map.setSun', { preset: 'moon' }).state;
    const turned = executeAndUndo(moon, 'map.setSun', { direction: 120, elevation: 10 });
    expect(turned.after.lighting.sun).toEqual({
      ...SUN_PRESETS.moon.sun,
      direction: 120,
      elevation: 10,
    });
    expect(turned.after.lighting.ambient).toBe(SUN_PRESETS.moon.ambient);
    expect(turned.undone).toEqual(moon);

    const fresh = run(freshMap(), 'map.setSun', { intensity: 1 }).state;
    expect(fresh.lighting.sun).toEqual({ ...SUN_PRESETS.moon.sun, intensity: 1 });
    expect(fresh.lighting.ambient).toBe('ffffff'); // no preset: the ambient stays
  });

  it('switching off keeps the values; changing values while off keeps it off', () => {
    const moon = run(freshMap(), 'map.setSun', { preset: 'moon' }).state;
    const off = executeAndUndo(moon, 'map.setSun', { enabled: false });
    expect(off.after.lighting.sun).toEqual({ ...SUN_PRESETS.moon.sun, enabled: false });
    expect(off.undone).toEqual(moon);
    const moved = run(off.after, 'map.setSun', { direction: 200 }).state;
    expect(moved.lighting.sun?.enabled).toBe(false);
    // A preset switches it on again, with the preset's values.
    const sun = run(moved, 'map.setSun', { preset: 'sun', direction: 10 }).state;
    expect(sun.lighting).toMatchObject({
      ambient: SUN_PRESETS.sun.ambient,
      sun: { ...SUN_PRESETS.sun.sun, direction: 10 },
    });
  });

  it('reports no change and rejects bad values', () => {
    const moon = run(freshMap(), 'map.setSun', { preset: 'moon' }).state;
    expect(runFailing(moon, 'map.setSun', { preset: 'moon' }).code).toBe('no_change');
    expect(runFailing(moon, 'map.setSun', { elevation: 90 }).code).toBe('invalid_params');
    expect(runFailing(moon, 'map.setSun', { preset: 'dusk' }).code).toBe('invalid_params');
    expect(runFailing(moon, 'map.setSun', { color: 'blue' }).code).toBe('invalid_params');
  });

  it('property: any sequence of sun changes is undone exactly', () => {
    const change = fc.record(
      {
        preset: fc.constantFrom('moon', 'sun'),
        enabled: fc.boolean(),
        direction: fc.integer({ min: -360, max: 360 }),
        elevation: fc.integer({ min: 5, max: 85 }),
        intensity: fc.double({ min: 0, max: 2, noNaN: true }),
      },
      { requiredKeys: [] },
    );
    fc.assert(
      fc.property(change, (params) => {
        const before = run(freshMap(), 'map.setLighting', { ambient: '808080' }).state;
        const result = executeOrSame(before, params);
        expect(result).toEqual(before);
      }),
      { numRuns: 200 },
    );
  });

  it('set_lighting leaves the sun alone, and its undo keeps it', () => {
    const moon = run(freshMap(), 'map.setSun', { preset: 'moon' }).state;
    const r = executeAndUndo(moon, 'map.setLighting', { ambient: '101010', baked: false });
    expect(r.after.lighting.sun).toEqual(SUN_PRESETS.moon.sun);
    expect(r.undone).toEqual(moon);
    expect(runFailing(moon, 'map.setLighting', { sun: null }).code).toBe('invalid_params');
  });
});

/** Executes and undoes the change; a "no change" leaves the map as it was. */
function executeOrSame(before: MapState, params: Record<string, unknown>): MapState {
  try {
    return executeAndUndo(before, 'map.setSun', params).undone;
  } catch {
    expect(runFailing(before, 'map.setSun', params).code).toBe('no_change');
    return before;
  }
}

describe('object height (ADR-0023)', () => {
  const asset = (m: MapState) =>
    m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements.filter(isAssetElement)))[0];
  const base = {
    id: 'c',
    layerId: 'id-3',
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 1,
    y: 1,
  };

  it('asset.place stores a height only when given; asset.update sets and clears it; undo restores', () => {
    const plain = run(freshMap(), 'asset.place', base).state;
    expect(asset(plain)).not.toHaveProperty('height');
    expect(asset(run(freshMap(), 'asset.place', { ...base, height: 2 }).state)?.height).toBe(2);

    const set = executeAndUndo(plain, 'asset.update', { assets: [{ id: 'c', height: 3 }] });
    expect(asset(set.after)?.height).toBe(3);
    expect(set.undone).toEqual(plain);
    const cleared = run(set.after, 'asset.update', { assets: [{ id: 'c', height: null }] }).state;
    expect(asset(cleared)).not.toHaveProperty('height');
    const moved = run(set.after, 'asset.update', { assets: [{ id: 'c', dx: 5 }] }).state;
    expect(asset(moved)?.height).toBe(3);
    expect(runFailing(plain, 'asset.update', { assets: [{ id: 'c', height: 21 }] }).code).toBe(
      'invalid_params',
    );
  });

  it('defaults by words in the image path, first match wins; an own height overrides it', () => {
    expect(defaultObjectHeight('textures/objects/nature/trees/Oak_Big_01.png')).toBe(4);
    expect(defaultObjectHeight('textures/objects/furniture/table_round.png')).toBe(0.75);
    expect(defaultObjectHeight('textures/objects/decor/Rug_Red.png')).toBe(0);
    expect(defaultObjectHeight('textures/objects/flowers/tree_blossoms.png')).toBe(0); // flat first
    expect(defaultObjectHeight('textures/objects/structures/stone_pillar.png')).toBe(2);
    expect(defaultObjectHeight('textures/objects/nature/Boulder_02.png')).toBe(1);
    expect(defaultObjectHeight('textures/objects/misc/lantern.png')).toBe(0.5);
    expect(objectHeight({ path: 'textures/objects/trees/pine.png' })).toBe(4);
    expect(objectHeight({ path: 'textures/objects/trees/pine.png', height: 1.5 })).toBe(1.5);
  });

  it('shadow length is height ÷ tan(elevation); drop shadows scale with it, clamped', () => {
    expect(shadowLengthCells(1, { elevation: 45 })).toBeCloseTo(1, 10);
    expect(shadowLengthCells(2, { elevation: 30 })).toBeCloseTo(2 * Math.sqrt(3), 10);
    expect(dropShadowFactor({ elevation: 45 })).toBeCloseTo(1, 10);
    expect(dropShadowFactor({ elevation: 5 })).toBe(3);
    expect(dropShadowFactor({ elevation: 85 })).toBe(0.5);
  });
});
