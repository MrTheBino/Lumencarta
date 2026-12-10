import { describe, expect, it } from 'vitest';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const twoLayers = () =>
  run(freshMap(), 'layer.add', { floorId: 'id-2', id: 'l2', name: 'Props' }).state;
const layerIds = (m: ReturnType<typeof freshMap>) => m.floors[0]?.layers.map((l) => l.id);

describe('layer.add', () => {
  it('execute: adds a visible, empty layer on top', () => {
    const { after } = executeAndUndo(freshMap(), 'layer.add', {
      floorId: 'id-2',
      id: 'l2',
      name: 'Props',
    });
    expect(after.floors[0]?.layers[1]).toEqual({
      id: 'l2',
      name: 'Props',
      visible: true,
      elements: [],
    });
  });

  it('execute: inserts at an index', () => {
    const { after } = executeAndUndo(freshMap(), 'layer.add', {
      floorId: 'id-2',
      id: 'l0',
      name: 'Base',
      index: 0,
    });
    expect(layerIds(after)).toEqual(['l0', 'id-3']);
  });

  it('undo: restores the previous map exactly', () => {
    const before = freshMap();
    expect(
      executeAndUndo(before, 'layer.add', { floorId: 'id-2', id: 'l2', name: 'Props' }).undone,
    ).toEqual(before);
  });

  it('rejects unknown floors and used IDs', () => {
    expect(runFailing(freshMap(), 'layer.add', { floorId: 'nope', id: 'l2', name: 'X' }).code).toBe(
      'not_found',
    );
    expect(
      runFailing(freshMap(), 'layer.add', { floorId: 'id-2', id: 'id-2', name: 'X' }).code,
    ).toBe('conflict');
  });
});

describe('layer.remove', () => {
  it('execute: removes the layer', () => {
    expect(layerIds(executeAndUndo(twoLayers(), 'layer.remove', { id: 'id-3' }).after)).toEqual([
      'l2',
    ]);
  });

  it('undo: puts the layer back at its position', () => {
    const before = twoLayers();
    expect(executeAndUndo(before, 'layer.remove', { id: 'id-3' }).undone).toEqual(before);
  });

  it('refuses to remove the last layer of a floor or an unknown layer', () => {
    expect(runFailing(freshMap(), 'layer.remove', { id: 'id-3' }).message).toMatch(
      /at least one layer/,
    );
    expect(runFailing(freshMap(), 'layer.remove', { id: 'nope' }).code).toBe('not_found');
  });
});

describe('layer.restore', () => {
  const layer = {
    id: 'lx',
    name: 'Props',
    visible: false,
    elements: [{ id: 'ex', kind: 'note', text: 'hi' }],
  };

  it('execute: inserts the layer with its elements', () => {
    const { after } = executeAndUndo(freshMap(), 'layer.restore', {
      floorId: 'id-2',
      layer,
      index: 1,
    });
    expect(after.floors[0]?.layers[1]).toEqual(layer);
  });

  it('undo: removes it again', () => {
    const before = freshMap();
    expect(
      executeAndUndo(before, 'layer.restore', { floorId: 'id-2', layer, index: 1 }).undone,
    ).toEqual(before);
  });

  it('rejects unknown floors and used IDs', () => {
    expect(runFailing(freshMap(), 'layer.restore', { floorId: 'nope', layer, index: 0 }).code).toBe(
      'not_found',
    );
    const clash = { ...layer, elements: [{ id: 'id-1', kind: 'note' }] };
    expect(
      runFailing(freshMap(), 'layer.restore', { floorId: 'id-2', layer: clash, index: 0 }).code,
    ).toBe('conflict');
  });
});

describe('layer.rename', () => {
  it('execute: renames', () => {
    expect(
      executeAndUndo(freshMap(), 'layer.rename', { id: 'id-3', name: 'Tiles' }).after.floors[0]
        ?.layers[0]?.name,
    ).toBe('Tiles');
  });

  it('undo: restores the old name', () => {
    const before = freshMap();
    expect(executeAndUndo(before, 'layer.rename', { id: 'id-3', name: 'Tiles' }).undone).toEqual(
      before,
    );
  });

  it('rejects unknown layers', () => {
    expect(runFailing(freshMap(), 'layer.rename', { id: 'nope', name: 'X' }).message).toMatch(
      /get_map_state/,
    );
  });
});

describe('layer.move', () => {
  it('execute: moves a layer within its floor', () => {
    expect(
      layerIds(executeAndUndo(twoLayers(), 'layer.move', { id: 'l2', index: 0 }).after),
    ).toEqual(['l2', 'id-3']);
  });

  it('undo: restores the order', () => {
    const before = twoLayers();
    expect(executeAndUndo(before, 'layer.move', { id: 'l2', index: 0 }).undone).toEqual(before);
  });

  it('rejects out-of-range indexes and unknown layers', () => {
    expect(runFailing(twoLayers(), 'layer.move', { id: 'l2', index: 5 }).message).toMatch(/0–1/);
    expect(runFailing(twoLayers(), 'layer.move', { id: 'nope', index: 0 }).code).toBe('not_found');
  });
});

describe('layer.setVisible', () => {
  it('execute: hides a layer', () => {
    expect(
      executeAndUndo(freshMap(), 'layer.setVisible', { id: 'id-3', visible: false }).after.floors[0]
        ?.layers[0]?.visible,
    ).toBe(false);
  });

  it('undo: restores visibility', () => {
    const before = freshMap();
    expect(
      executeAndUndo(before, 'layer.setVisible', { id: 'id-3', visible: false }).undone,
    ).toEqual(before);
  });

  it('rejects unknown layers', () => {
    expect(runFailing(freshMap(), 'layer.setVisible', { id: 'nope', visible: true }).code).toBe(
      'not_found',
    );
  });
});

describe('layer.setLocked', () => {
  it('execute: locks a layer (locked: true) and unlocks it (field removed)', () => {
    const locked = executeAndUndo(freshMap(), 'layer.setLocked', { id: 'id-3', locked: true });
    expect(locked.after.floors[0]?.layers[0]).toMatchObject({ locked: true });
    const unlocked = executeAndUndo(locked.after, 'layer.setLocked', { id: 'id-3', locked: false });
    expect(unlocked.after.floors[0]?.layers[0]).not.toHaveProperty('locked');
  });

  it('undo: restores the exact layer, locked or not', () => {
    const before = freshMap();
    const lock = executeAndUndo(before, 'layer.setLocked', { id: 'id-3', locked: true });
    expect(lock.undone).toEqual(before);
    expect(
      executeAndUndo(lock.after, 'layer.setLocked', { id: 'id-3', locked: false }).undone,
    ).toEqual(lock.after);
    expect(
      executeAndUndo(lock.after, 'layer.setLocked', { id: 'id-3', locked: true }).undone,
    ).toEqual(lock.after);
  });

  it('rejects unknown layers', () => {
    expect(runFailing(freshMap(), 'layer.setLocked', { id: 'nope', locked: true }).code).toBe(
      'not_found',
    );
  });
});
