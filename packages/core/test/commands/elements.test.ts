import { describe, expect, it } from 'vitest';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
const withCrate = () =>
  run(freshMap(), 'asset.place', { id: 'a1', layerId: 'id-3', ...crate, x: 128, y: 128 }).state;
const elements = (m: ReturnType<typeof freshMap>) => m.floors[0]?.layers[0]?.elements;

describe('asset.place', () => {
  it('execute: places an asset with defaults for rotation, scale, mirror, tint and shadow', () => {
    const { after } = executeAndUndo(freshMap(), 'asset.place', {
      id: 'a1',
      layerId: 'id-3',
      ...crate,
      x: 640,
      y: 896,
    });
    expect(elements(after)).toEqual([
      {
        id: 'a1',
        kind: 'asset',
        ...crate,
        x: 640,
        y: 896,
        rotation: 0,
        scale: 1,
        mirror: false,
        tint: null,
        shadow: 'default',
      },
    ]);
  });

  it('execute: inserts at an index with rotation and scale', () => {
    const { after } = executeAndUndo(withCrate(), 'asset.place', {
      id: 'a0',
      layerId: 'id-3',
      ...crate,
      x: 1,
      y: 2,
      rotation: 90,
      scale: 2,
      index: 0,
    });
    expect(elements(after)?.map((e) => e.id)).toEqual(['a0', 'a1']);
    expect(elements(after)?.[0]).toMatchObject({ rotation: 90, scale: 2 });
  });

  it('undo: restores the previous map exactly', () => {
    const before = withCrate();
    expect(
      executeAndUndo(before, 'asset.place', { id: 'a2', layerId: 'id-3', ...crate, x: 0, y: 0 })
        .undone,
    ).toEqual(before);
  });

  it('rejects unknown layers, used IDs and invalid fields with clear messages', () => {
    expect(
      runFailing(freshMap(), 'asset.place', { id: 'a1', layerId: 'nope', ...crate, x: 0, y: 0 })
        .code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'asset.place', { id: 'id-2', layerId: 'id-3', ...crate, x: 0, y: 0 })
        .code,
    ).toBe('conflict');
    expect(
      runFailing(freshMap(), 'asset.place', {
        id: 'a',
        layerId: 'id-3',
        pack: 'p',
        path: 'crate.png',
        x: 0,
        y: 0,
      }).message,
    ).toMatch(/start with "textures\/"/);
    expect(
      runFailing(freshMap(), 'asset.place', {
        id: 'a',
        layerId: 'id-3',
        ...crate,
        x: 0,
        y: 0,
        scale: 0,
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(freshMap(), 'asset.place', {
        id: 'a',
        layerId: 'id-3',
        ...crate,
        x: Number.NaN,
        y: 0,
      }).code,
    ).toBe('invalid_params');
  });
});

describe('element.remove', () => {
  it('execute: removes the element', () => {
    expect(elements(executeAndUndo(withCrate(), 'element.remove', { id: 'a1' }).after)).toEqual([]);
  });

  it('undo: puts the element back at its position', () => {
    const before = run(withCrate(), 'asset.place', {
      id: 'a2',
      layerId: 'id-3',
      ...crate,
      x: 5,
      y: 5,
    }).state;
    expect(executeAndUndo(before, 'element.remove', { id: 'a1' }).undone).toEqual(before);
  });

  it('rejects unknown elements', () => {
    expect(runFailing(freshMap(), 'element.remove', { id: 'nope' }).message).toMatch(
      /get_map_state/,
    );
  });
});

describe('element.restore', () => {
  const note = { id: 'n1', kind: 'note', text: 'unknown kinds are kept as they are' };

  it('execute: inserts the element', () => {
    expect(
      elements(
        executeAndUndo(freshMap(), 'element.restore', { layerId: 'id-3', element: note, index: 0 })
          .after,
      ),
    ).toEqual([note]);
  });

  it('undo: removes it again', () => {
    const before = freshMap();
    expect(
      executeAndUndo(before, 'element.restore', { layerId: 'id-3', element: note, index: 0 })
        .undone,
    ).toEqual(before);
  });

  it('rejects unknown layers, used IDs and invalid elements of known kinds', () => {
    expect(
      runFailing(freshMap(), 'element.restore', { layerId: 'nope', element: note, index: 0 }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'element.restore', {
        layerId: 'id-3',
        element: { ...note, id: 'id-1' },
        index: 0,
      }).code,
    ).toBe('conflict');
    const badAsset = {
      id: 'b',
      kind: 'asset',
      pack: 'p',
      path: 'textures/x.png',
      x: 0,
      y: 0,
      rotation: 0,
      scale: 0,
    };
    expect(
      runFailing(freshMap(), 'element.restore', { layerId: 'id-3', element: badAsset, index: 0 })
        .code,
    ).toBe('invariant_violation');
  });
});

describe('assetPixelScale (Q-019)', () => {
  it('draws images 1:1 at 256 px per cell and scales with cell size and element scale', async () => {
    const { assetPixelScale } = await import('../../src/elements/asset');
    expect(assetPixelScale(256, 1)).toBe(1);
    expect(assetPixelScale(128, 1)).toBe(0.5);
    expect(assetPixelScale(256, 2)).toBe(2);
    // A 295 px Dysonesque image on a 256 px map is 1.15 cells wide, as in DungeonDraft.
    expect((295 * assetPixelScale(256, 1)) / 256).toBeCloseTo(1.152, 3);
  });
});
