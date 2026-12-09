import { areaOf } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import { checkElements } from '../../src/elements/validate';
import { isWaterElement } from '../../src/elements/water';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const waters = (m: MapState) => m.floors[0]?.layers[0]?.elements.filter(isWaterElement) ?? [];
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

describe('water.add', () => {
  it('execute: adds water with DungeonDraft defaults, in map pixels', () => {
    const m = run(freshMap(), 'water.add', {
      id: 'w',
      layerId: 'id-3',
      shape: rect(2, 2, 4, 3),
    }).state;
    expect(waters(m)).toEqual([
      expect.objectContaining({
        id: 'w',
        deep: '3aa19a',
        shallow: '8bceb0',
        blend: 1.5,
        shoreline: true,
      }),
    ]);
    expect(areaOf(waters(m)[0]?.polygons ?? [])).toBe(4 * 3 * 256 * 256);
    expect(checkElements(m, registry)).toEqual([]);
  });

  it('merges touching water and keeps the first colours; undo restores exactly', () => {
    const one = run(freshMap(), 'water.add', {
      id: 'a',
      layerId: 'id-3',
      shape: rect(2, 2, 4, 3),
      deep: '112233',
    }).state;
    const r = executeAndUndo(one, 'water.add', {
      id: 'b',
      layerId: 'id-3',
      shape: rect(5, 2, 4, 3),
      deep: 'ffffff',
    });
    expect(waters(r.after).map((w) => [w.id, w.deep])).toEqual([['a', '112233']]);
    expect(areaOf(waters(r.after)[0]?.polygons ?? [])).toBe(7 * 3 * 256 * 256);
    expect(r.undone).toEqual(one);
    const separate = run(one, 'water.add', {
      id: 'c',
      layerId: 'id-3',
      shape: rect(20, 10, 2, 2),
    }).state;
    expect(waters(separate).map((w) => w.id)).toEqual(['a', 'c']);
  });

  it('rejects unknown layers, used IDs, empty shapes and bad colours', () => {
    expect(
      runFailing(freshMap(), 'water.add', { id: 'w', layerId: 'x', shape: rect(1, 1, 1, 1) }).code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'water.add', { id: 'id-3', layerId: 'id-3', shape: rect(1, 1, 1, 1) })
        .code,
    ).toBe('conflict');
    expect(
      runFailing(freshMap(), 'water.add', {
        id: 'w',
        layerId: 'id-3',
        shape: {
          type: 'polygon',
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
            { x: 2, y: 2 },
          ],
        },
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(freshMap(), 'water.add', {
        id: 'w',
        layerId: 'id-3',
        shape: rect(1, 1, 1, 1),
        deep: 'blue',
      }).code,
    ).toBe('invalid_params');
  });
});

describe('water.subtract', () => {
  const lake = run(freshMap(), 'water.add', {
    id: 'w',
    layerId: 'id-3',
    shape: rect(2, 2, 6, 6),
  }).state;

  it('cuts an island; undo restores exactly', () => {
    const r = executeAndUndo(lake, 'water.subtract', { layerId: 'id-3', shape: rect(4, 4, 2, 2) });
    expect(waters(r.after)[0]?.polygons[0]?.holes).toHaveLength(1);
    expect(r.undone).toEqual(lake);
  });

  it('removes water that is cut away completely, and refuses cuts that miss', () => {
    expect(
      waters(run(lake, 'water.subtract', { layerId: 'id-3', shape: rect(0, 0, 10, 10) }).state),
    ).toEqual([]);
    expect(
      runFailing(lake, 'water.subtract', { layerId: 'id-3', shape: rect(20, 20, 1, 1) }).code,
    ).toBe('not_found');
    expect(runFailing(lake, 'water.subtract', { layerId: 'x', shape: rect(2, 2, 1, 1) }).code).toBe(
      'not_found',
    );
  });
});
