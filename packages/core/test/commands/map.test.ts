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
