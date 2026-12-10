import { describe, expect, it } from 'vitest';
import { executeAndUndo, freshMap, runFailing } from '../helpers';

describe('map.setProperties', () => {
  it('execute: changes only the given properties', () => {
    const { after } = executeAndUndo(freshMap(), 'map.setProperties', {
      name: 'Crypt',
      widthCells: 40,
    });
    expect(after).toEqual({ ...freshMap(), name: 'Crypt', widthCells: 40 });
  });

  it('undo: restores every property exactly', () => {
    const before = freshMap();
    const { undone } = executeAndUndo(before, 'map.setProperties', {
      name: 'Crypt',
      widthCells: 12,
      heightCells: 9,
      cellSizePx: 128,
    });
    expect(undone).toEqual(before);
  });

  it('rejects an empty change and out-of-range values with clear messages', () => {
    expect(runFailing(freshMap(), 'map.setProperties', {}).message).toMatch(/at least one/);
    expect(runFailing(freshMap(), 'map.setProperties', { widthCells: 501 }).message).toMatch(
      /limited to 500 cells/,
    );
    expect(runFailing(freshMap(), 'map.setProperties', { name: '   ' }).message).toMatch(
      /must not be empty/,
    );
    expect(runFailing(freshMap(), 'map.setProperties', { colour: 'red' }).code).toBe(
      'invalid_params',
    );
  });
});

describe('map.setPacks', () => {
  it('execute: stores the chosen packs sorted and once each; null means every pack', () => {
    const chosen = executeAndUndo(freshMap(), 'map.setPacks', { packs: ['b', 'a', 'b'] });
    expect(chosen.after.packs).toEqual(['a', 'b']);
    const all = executeAndUndo(chosen.after, 'map.setPacks', { packs: null });
    expect(all.after).not.toHaveProperty('packs');
    expect(executeAndUndo(freshMap(), 'map.setPacks', { packs: [] }).after.packs).toEqual([]);
  });

  it('undo: restores the exact map, with or without a choice', () => {
    const before = freshMap();
    const chosen = executeAndUndo(before, 'map.setPacks', { packs: ['a'] });
    expect(chosen.undone).toEqual(before);
    expect(executeAndUndo(chosen.after, 'map.setPacks', { packs: null }).undone).toEqual(
      chosen.after,
    );
    expect(executeAndUndo(chosen.after, 'map.setPacks', { packs: ['c'] }).undone).toEqual(
      chosen.after,
    );
  });

  it('rejects empty pack IDs', () => {
    expect(runFailing(freshMap(), 'map.setPacks', { packs: [''] }).code).toBe('invalid_params');
  });
});
