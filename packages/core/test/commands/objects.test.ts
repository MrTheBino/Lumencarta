import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SHADOWS } from '../../src/model/factory';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
/** Map with assets a, b, c on layer id-3 and a second layer L2. */
function withAssets(): MapState {
  let m = run(freshMap(), 'layer.add', { id: 'L2', floorId: 'id-2', name: 'Top' }).state;
  for (const [id, x] of [
    ['a', 100],
    ['b', 200],
    ['c', 300],
  ] as const)
    m = run(m, 'asset.place', { id, layerId: 'id-3', ...crate, x, y: 50 }).state;
  return m;
}
const ids = (m: MapState, layer = 0) => m.floors[0]?.layers[layer]?.elements.map((e) => e.id);
const el = (m: MapState, id: string) =>
  m.floors
    .flatMap((f) => f.layers)
    .flatMap((l) => l.elements)
    .find((e) => e.id === id);

describe('asset.update', () => {
  it('changes only what is given, for several assets in one step; undo restores exactly', () => {
    const base = withAssets();
    const r = executeAndUndo(base, 'asset.update', {
      assets: [
        { id: 'a', rotation: 30, mirror: true, tint: 'c08040' },
        { id: 'b', dx: 10, dy: -5, scale: 2, shadow: { strength: 0.8 } },
      ],
    });
    expect(el(r.after, 'a')).toMatchObject({
      x: 100,
      rotation: 30,
      mirror: true,
      tint: 'c08040',
      shadow: 'default',
    });
    expect(el(r.after, 'b')).toMatchObject({ x: 210, y: 45, scale: 2, shadow: { strength: 0.8 } });
    expect(el(r.after, 'c')).toEqual(el(base, 'c'));
    expect(r.undone).toEqual(base);
    expect(
      el(run(r.after, 'asset.update', { assets: [{ id: 'a', tint: null }] }).state, 'a'),
    ).toMatchObject({ tint: null });
  });

  it('reorders within a layer and moves to another layer, exactly undoable', () => {
    const base = withAssets();
    expect(
      ids(executeAndUndo(base, 'asset.update', { assets: [{ id: 'a' }], order: 'front' }).after),
    ).toEqual(['b', 'c', 'a']);
    expect(ids(run(base, 'asset.update', { assets: [{ id: 'c' }], order: 'back' }).state)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(
      ids(run(base, 'asset.update', { assets: [{ id: 'a' }], order: 'forward' }).state),
    ).toEqual(['b', 'a', 'c']);
    expect(
      ids(run(base, 'asset.update', { assets: [{ id: 'c' }], order: 'backward' }).state),
    ).toEqual(['a', 'c', 'b']);
    const moved = executeAndUndo(base, 'asset.update', {
      assets: [{ id: 'b', x: 999 }, { id: 'c' }],
      layerId: 'L2',
    });
    expect(ids(moved.after, 0)).toEqual(['a']);
    expect(ids(moved.after, 1)).toEqual(['b', 'c']);
    expect(el(moved.after, 'b')).toMatchObject({ x: 999 });
    expect(moved.undone).toEqual(base);
  });

  it('property: random updates undo exactly', () => {
    const change = fc.record(
      {
        id: fc.constantFrom('a', 'b', 'c'),
        dx: fc.integer({ min: -50, max: 50 }),
        rotation: fc.integer({ min: -360, max: 360 }),
        mirror: fc.boolean(),
        tint: fc.constantFrom(null, '112233', 'ffffff'),
        opacity: fc.constantFrom(0, 0.35, 1),
      },
      { requiredKeys: ['id'] },
    );
    fc.assert(
      fc.property(
        fc.uniqueArray(change, { minLength: 1, maxLength: 3, selector: (c) => c.id }),
        fc.option(fc.constantFrom('front', 'back', 'forward', 'backward'), { nil: undefined }),
        fc.option(fc.constantFrom('id-3', 'L2'), { nil: undefined }),
        (assets, order, layerId) => {
          const base = withAssets();
          const params = { assets, ...(order && { order }), ...(layerId && { layerId }) };
          let done;
          try {
            done = run(base, 'asset.update', params);
          } catch {
            return; // no_change
          }
          expect(run(done.state, done.inverse.type, done.inverse.params).state).toEqual(base);
        },
      ),
      { numRuns: 80 },
    );
  });

  it('rejects unknown or non-asset IDs, duplicates, unknown layers and no-ops', () => {
    const base = withAssets();
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'x' }] }).code).toBe('not_found');
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'id-3' }] }).code).toBe('not_found');
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'a' }, { id: 'a' }] }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'a' }], layerId: 'nope' }).code).toBe(
      'not_found',
    );
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'a', rotation: 0 }] }).code).toBe(
      'no_change',
    );
    expect(runFailing(base, 'asset.update', { assets: [{ id: 'a', tint: 'red' }] }).code).toBe(
      'invalid_params',
    );
  });
});

describe('object opacity (UI-25)', () => {
  it('asset.place stores an opacity only below 1; undo removes the object', () => {
    const plain = run(freshMap(), 'asset.place', {
      id: 'p',
      layerId: 'id-3',
      ...crate,
      x: 0,
      y: 0,
    });
    expect(el(plain.state, 'p')).not.toHaveProperty('opacity');
    const opaque = run(freshMap(), 'asset.place', {
      id: 'p',
      layerId: 'id-3',
      ...crate,
      x: 0,
      y: 0,
      opacity: 1,
    });
    expect(el(opaque.state, 'p')).not.toHaveProperty('opacity');
    const r = executeAndUndo(freshMap(), 'asset.place', {
      id: 'p',
      layerId: 'id-3',
      ...crate,
      x: 0,
      y: 0,
      opacity: 0.4,
    });
    expect(el(r.after, 'p')).toMatchObject({ opacity: 0.4 });
    expect(r.undone).toEqual(freshMap());
  });

  it('asset.update sets it for several objects in one step, 1 removes it; undo restores exactly', () => {
    const base = withAssets();
    const faded = executeAndUndo(base, 'asset.update', {
      assets: [
        { id: 'a', opacity: 0.5 },
        { id: 'b', opacity: 0 },
      ],
    });
    expect(el(faded.after, 'a')).toMatchObject({ opacity: 0.5 });
    expect(el(faded.after, 'b')).toMatchObject({ opacity: 0 });
    expect(el(faded.after, 'c')).not.toHaveProperty('opacity');
    expect(faded.undone).toEqual(base);
    const back = executeAndUndo(faded.after, 'asset.update', { assets: [{ id: 'a', opacity: 1 }] });
    expect(el(back.after, 'a')).not.toHaveProperty('opacity');
    expect(back.undone).toEqual(faded.after);
    // Other changes keep it.
    const moved = run(faded.after, 'asset.update', { assets: [{ id: 'a', dx: 5 }] }).state;
    expect(el(moved, 'a')).toMatchObject({ opacity: 0.5, x: 105 });
  });

  it('refuses values outside 0–1', () => {
    for (const opacity of [1.5, -0.1])
      expect(
        runFailing(withAssets(), 'asset.update', { assets: [{ id: 'a', opacity }] }).code,
      ).toBe('invalid_params');
  });
});

describe('map.setShadowStyle', () => {
  it('changes only the given values; undo restores exactly', () => {
    const r = executeAndUndo(freshMap(), 'map.setShadowStyle', {
      objects: { direction: 90, strength: 0.7 },
      walls: { enabled: false },
    });
    expect(r.after.shadows).toEqual({
      objects: { ...DEFAULT_SHADOWS.objects, direction: 90, strength: 0.7 },
      walls: { ...DEFAULT_SHADOWS.walls, enabled: false },
    });
    expect(r.undone).toEqual(freshMap());
  });

  it('rejects out-of-range values and no-ops', () => {
    expect(runFailing(freshMap(), 'map.setShadowStyle', { objects: { strength: 2 } }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(freshMap(), 'map.setShadowStyle', { walls: { color: 'black' } }).code).toBe(
      'invalid_params',
    );
    expect(runFailing(freshMap(), 'map.setShadowStyle', { objects: { direction: 45 } }).code).toBe(
      'no_change',
    );
  });
});
