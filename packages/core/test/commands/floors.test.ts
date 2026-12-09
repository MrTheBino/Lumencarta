import { describe, expect, it } from 'vitest';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const twoFloors = () =>
  run(freshMap(), 'floor.add', { id: 'f2', layerId: 'l2', name: 'Upper floor' }).state;

describe('floor.add', () => {
  it('execute: adds a floor with one visible, empty layer on top', () => {
    const { after } = executeAndUndo(freshMap(), 'floor.add', {
      id: 'f2',
      layerId: 'l2',
      name: 'Upper floor',
    });
    expect(after.floors.map((f) => f.id)).toEqual(['id-2', 'f2']);
    expect(after.floors[1]).toEqual({
      id: 'f2',
      name: 'Upper floor',
      layers: [{ id: 'l2', name: 'Main', visible: true, elements: [] }],
    });
  });

  it('execute: inserts at an index', () => {
    const { after } = executeAndUndo(freshMap(), 'floor.add', {
      id: 'f0',
      layerId: 'l0',
      name: 'Cellar',
      layerName: 'Ground',
      index: 0,
    });
    expect(after.floors.map((f) => f.id)).toEqual(['f0', 'id-2']);
    expect(after.floors[0]?.layers[0]?.name).toBe('Ground');
  });

  it('undo: restores the previous map exactly', () => {
    const before = freshMap();
    expect(
      executeAndUndo(before, 'floor.add', { id: 'f2', layerId: 'l2', name: 'X' }).undone,
    ).toEqual(before);
  });

  it('rejects IDs already in use', () => {
    expect(runFailing(freshMap(), 'floor.add', { id: 'id-3', layerId: 'l2', name: 'X' }).code).toBe(
      'conflict',
    );
    expect(runFailing(freshMap(), 'floor.add', { id: 'f2', layerId: 'id-1', name: 'X' }).code).toBe(
      'conflict',
    );
    expect(
      runFailing(freshMap(), 'floor.add', { id: 'same', layerId: 'same', name: 'X' }).message,
    ).toMatch(/different IDs/);
  });
});

describe('floor.remove', () => {
  it('execute: removes the floor', () => {
    expect(
      executeAndUndo(twoFloors(), 'floor.remove', { id: 'id-2' }).after.floors.map((f) => f.id),
    ).toEqual(['f2']);
  });

  it('undo: puts the floor back at its position with all content', () => {
    const before = twoFloors();
    expect(executeAndUndo(before, 'floor.remove', { id: 'id-2' }).undone).toEqual(before);
  });

  it('refuses to remove the last floor or an unknown floor', () => {
    expect(runFailing(freshMap(), 'floor.remove', { id: 'id-2' }).message).toMatch(
      /at least one floor/,
    );
    expect(runFailing(freshMap(), 'floor.remove', { id: 'nope' }).code).toBe('not_found');
  });
});

describe('floor.restore', () => {
  const floor = {
    id: 'fx',
    name: 'Cellar',
    layers: [{ id: 'lx', name: 'Main', visible: true, elements: [{ id: 'ex', kind: 'note' }] }],
  };

  it('execute: inserts the floor with its content', () => {
    const { after } = executeAndUndo(freshMap(), 'floor.restore', { floor, index: 0 });
    expect(after.floors[0]).toEqual(floor);
  });

  it('undo: removes it again', () => {
    const before = freshMap();
    expect(executeAndUndo(before, 'floor.restore', { floor, index: 0 }).undone).toEqual(before);
  });

  it('rejects content whose IDs are already used', () => {
    const clash = { ...floor, layers: [{ ...floor.layers[0], id: 'id-3' }] };
    expect(runFailing(freshMap(), 'floor.restore', { floor: clash, index: 0 }).message).toMatch(
      /"id-3"/,
    );
  });
});

describe('floor.rename', () => {
  it('execute: renames', () => {
    expect(
      executeAndUndo(freshMap(), 'floor.rename', { id: 'id-2', name: 'Cellar' }).after.floors[0]
        ?.name,
    ).toBe('Cellar');
  });

  it('undo: restores the old name', () => {
    const before = freshMap();
    expect(executeAndUndo(before, 'floor.rename', { id: 'id-2', name: 'Cellar' }).undone).toEqual(
      before,
    );
  });

  it('rejects unknown floors', () => {
    expect(runFailing(freshMap(), 'floor.rename', { id: 'nope', name: 'X' }).message).toMatch(
      /get_map_state/,
    );
  });
});

describe('floor.move', () => {
  it('execute: moves a floor to a new index', () => {
    expect(
      executeAndUndo(twoFloors(), 'floor.move', { id: 'f2', index: 0 }).after.floors.map(
        (f) => f.id,
      ),
    ).toEqual(['f2', 'id-2']);
  });

  it('undo: restores the order', () => {
    const before = twoFloors();
    expect(executeAndUndo(before, 'floor.move', { id: 'f2', index: 0 }).undone).toEqual(before);
  });

  it('rejects out-of-range indexes and unknown floors', () => {
    expect(runFailing(twoFloors(), 'floor.move', { id: 'f2', index: 2 }).message).toMatch(/0–1/);
    expect(runFailing(twoFloors(), 'floor.move', { id: 'nope', index: 0 }).code).toBe('not_found');
  });
});
