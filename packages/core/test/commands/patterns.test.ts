import { areaOf } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import { isPatternElement } from '../../src/elements/pattern';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const floors = (m: MapState) => m.floors[0]?.layers[0]?.elements.filter(isPatternElement) ?? [];
const wood = { builtin: 'floor-wood' };

describe('pattern.add (paint floor)', () => {
  it('paints floor without walls; touching floor of the same texture merges; undo restores exactly', () => {
    const one = run(freshMap(), 'pattern.add', {
      id: 'a',
      layerId: 'id-3',
      shape: rect(1, 1, 3, 2),
      texture: wood,
    }).state;
    expect(floors(one)).toEqual([
      expect.objectContaining({ id: 'a', kind: 'pattern', texture: wood }),
    ]);
    const r = executeAndUndo(one, 'pattern.add', {
      id: 'b',
      layerId: 'id-3',
      shape: rect(4, 1, 2, 2),
      texture: wood,
    });
    expect(floors(r.after).map((f) => f.id)).toEqual(['a']);
    expect(areaOf(floors(r.after)[0]?.polygons ?? [])).toBe(5 * 2 * 256 * 256);
    expect(r.undone).toEqual(one);
    // Another texture does not merge.
    const two = run(one, 'pattern.add', {
      id: 'c',
      layerId: 'id-3',
      shape: rect(4, 1, 2, 2),
    }).state;
    expect(floors(two).map((f) => f.id)).toEqual(['a', 'c']);
  });

  it('rejects unknown layers, used IDs and empty shapes', () => {
    expect(
      runFailing(freshMap(), 'pattern.add', { id: 'a', layerId: 'x', shape: rect(1, 1, 1, 1) })
        .code,
    ).toBe('not_found');
    expect(
      runFailing(freshMap(), 'pattern.add', {
        id: 'id-3',
        layerId: 'id-3',
        shape: rect(1, 1, 1, 1),
      }).code,
    ).toBe('conflict');
    expect(
      runFailing(freshMap(), 'pattern.add', {
        id: 'a',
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
  });
});

describe('pattern.subtract (erase floor) and pattern.setStyle', () => {
  const base = run(freshMap(), 'pattern.add', {
    id: 'a',
    layerId: 'id-3',
    shape: rect(1, 1, 6, 6),
    texture: wood,
  }).state;

  it('cuts holes and removes floor erased completely; undo restores exactly', () => {
    const r = executeAndUndo(base, 'pattern.subtract', {
      layerId: 'id-3',
      shape: rect(3, 3, 2, 2),
    });
    expect(floors(r.after)[0]?.polygons[0]?.holes).toHaveLength(1);
    expect(r.undone).toEqual(base);
    expect(
      floors(run(base, 'pattern.subtract', { layerId: 'id-3', shape: rect(0, 0, 10, 10) }).state),
    ).toEqual([]);
    expect(
      runFailing(base, 'pattern.subtract', { layerId: 'id-3', shape: rect(20, 10, 1, 1) }).code,
    ).toBe('not_found');
    expect(
      runFailing(base, 'pattern.subtract', { layerId: 'x', shape: rect(1, 1, 1, 1) }).code,
    ).toBe('not_found');
  });

  it('changes the texture; rejects other kinds, unknown IDs and no-ops', () => {
    const r = executeAndUndo(base, 'pattern.setStyle', {
      id: 'a',
      texture: { builtin: 'floor-flagstone' },
    });
    expect(floors(r.after)[0]?.texture).toEqual({ builtin: 'floor-flagstone' });
    expect(r.undone).toEqual(base);
    expect(runFailing(base, 'pattern.setStyle', { id: 'a', texture: wood }).code).toBe('no_change');
    expect(runFailing(base, 'pattern.setStyle', { id: 'x', texture: wood }).code).toBe('not_found');
    const withWall = run(base, 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    }).state;
    expect(runFailing(withWall, 'pattern.setStyle', { id: 'w', texture: wood }).code).toBe(
      'invalid_params',
    );
  });
});
