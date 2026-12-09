import { describe, expect, it } from 'vitest';
import { createExampleMap } from '../../src/commands/example-map';
import { isAssetElement } from '../../src/elements/asset';
import { isLightElement } from '../../src/elements/light';
import { DEFAULT_LIGHTING } from '../../src/model/factory';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const lights = (m: MapState) =>
  m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements.filter(isLightElement)));

describe('light.add', () => {
  it('adds a light with the defaults; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'light.add', { id: 'l1', layerId: 'id-3', x: 640, y: 896 });
    expect(lights(r.after)).toEqual([
      {
        id: 'l1',
        kind: 'light',
        x: 640,
        y: 896,
        range: 5,
        intensity: 1,
        color: 'ffe6b4',
        texture: { builtin: 'light-soft' },
        rotation: 0,
        shadows: true,
        bake: true,
        export: true,
      },
    ]);
    expect(r.undone).toEqual(before);
  });

  it('takes a pack light texture and every field', () => {
    const texture = { pack: 'FA35OB01', path: 'textures/lights/Circle_A.png' };
    const after = run(freshMap(), 'light.add', {
      id: 'l1',
      layerId: 'id-3',
      x: 1,
      y: 2,
      range: 3.3,
      intensity: 2,
      color: '80beff',
      texture,
      rotation: 30,
      shadows: false,
      bake: false,
      export: false,
    }).state;
    expect(lights(after)[0]).toMatchObject({
      range: 3.3,
      intensity: 2,
      color: '80beff',
      texture,
      rotation: 30,
      shadows: false,
      bake: false,
      export: false,
    });
  });

  it('rejects unknown layers, used IDs, bad values and non-light built-in textures', () => {
    const base = { id: 'l1', layerId: 'id-3', x: 0, y: 0 };
    expect(runFailing(freshMap(), 'light.add', { ...base, layerId: 'x' }).code).toBe('not_found');
    expect(runFailing(freshMap(), 'light.add', { ...base, id: 'id-3' }).code).toBe('conflict');
    expect(runFailing(freshMap(), 'light.add', { ...base, range: 0 }).code).toBe('invalid_params');
    expect(runFailing(freshMap(), 'light.add', { ...base, intensity: -1 }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(freshMap(), 'light.add', { ...base, color: 'FFF' }).code).toBe(
      'invalid_params',
    );
    expect(
      runFailing(freshMap(), 'light.add', { ...base, texture: { builtin: 'floor-wood' } }).message,
    ).toMatch(/built-in light texture/);
  });
});

describe('light.update', () => {
  const twoLights = () => {
    let m = run(freshMap(), 'light.add', { id: 'a', layerId: 'id-3', x: 0, y: 0 }).state;
    m = run(m, 'layer.add', { id: 'id-9', floorId: 'id-2', name: 'Lights' }).state;
    return run(m, 'light.add', { id: 'b', layerId: 'id-9', x: 100, y: 100 }).state;
  };

  it('changes several lights on several layers in one step; undo restores exactly', () => {
    const before = twoLights();
    const r = executeAndUndo(before, 'light.update', {
      lights: [
        { id: 'a', color: 'ff0000', intensity: 2 },
        { id: 'b', dx: 10, dy: -5, shadows: false },
      ],
    });
    const [a, b] = lights(r.after);
    expect(a).toMatchObject({ id: 'a', color: 'ff0000', intensity: 2, x: 0, y: 0 });
    expect(b).toMatchObject({ id: 'b', x: 110, y: 95, shadows: false, color: 'ffe6b4' });
    expect(r.undone).toEqual(before);
  });

  it('fails as a whole when a light is missing or not a light; reports no change', () => {
    const m = twoLights();
    expect(
      runFailing(m, 'light.update', {
        lights: [
          { id: 'a', x: 5 },
          { id: 'zz', x: 1 },
        ],
      }).code,
    ).toBe('not_found');
    expect(runFailing(createExampleMap(), 'light.update', { lights: [{ id: 'id-8' }] }).code).toBe(
      'not_found',
    );
    expect(runFailing(m, 'light.update', { lights: [{ id: 'a', x: 0 }] }).code).toBe('no_change');
    expect(
      runFailing(m, 'light.update', {
        lights: [
          { id: 'a', x: 1 },
          { id: 'a', x: 2 },
        ],
      }).code,
    ).toBe('invalid_params');
  });
});

describe('map.setLighting', () => {
  it('changes only the given values; undo restores exactly', () => {
    const before = freshMap();
    expect(before.lighting).toEqual(DEFAULT_LIGHTING);
    const r = executeAndUndo(before, 'map.setLighting', { ambient: '4d4d4d' });
    expect(r.after.lighting).toEqual({ ...DEFAULT_LIGHTING, ambient: '4d4d4d' });
    expect(r.undone).toEqual(before);
    const full = run(before, 'map.setLighting', { foundry: 'full', baked: false }).state;
    expect(full.lighting).toEqual({ ambient: 'ffffff', baked: false, foundry: 'full' });
  });

  it('reports no change and rejects bad values', () => {
    expect(runFailing(freshMap(), 'map.setLighting', { ambient: 'ffffff' }).code).toBe('no_change');
    expect(runFailing(freshMap(), 'map.setLighting', { foundry: 'bright' }).code).toBe(
      'invalid_params',
    );
  });
});

describe('asset blocksLight', () => {
  const asset = (m: MapState) =>
    m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements.filter(isAssetElement)))[0];

  it('asset.place stores it only when on; asset.update turns it on and off; undo restores', () => {
    const base = {
      id: 'c',
      layerId: 'id-3',
      pack: 'mini0001',
      path: 'textures/objects/crate_1x1.png',
      x: 1,
      y: 1,
    };
    const plain = run(freshMap(), 'asset.place', base).state;
    expect(asset(plain)).not.toHaveProperty('blocksLight');
    const blocking = run(freshMap(), 'asset.place', { ...base, blocksLight: true }).state;
    expect(asset(blocking)?.blocksLight).toBe(true);

    const on = executeAndUndo(plain, 'asset.update', { assets: [{ id: 'c', blocksLight: true }] });
    expect(asset(on.after)?.blocksLight).toBe(true);
    expect(on.undone).toEqual(plain);
    const off = run(on.after, 'asset.update', { assets: [{ id: 'c', blocksLight: false }] }).state;
    expect(asset(off)).not.toHaveProperty('blocksLight');
    // Changing something else keeps it.
    const moved = run(on.after, 'asset.update', { assets: [{ id: 'c', dx: 5 }] }).state;
    expect(asset(moved)?.blocksLight).toBe(true);
  });
});
