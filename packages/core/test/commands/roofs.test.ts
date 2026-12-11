import { describe, expect, it } from 'vitest';
import { isRoofElement, roofPartRef } from '../../src/elements/roof';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const roofs = (m: MapState) =>
  m.floors.flatMap((f) => f.layers.flatMap((l) => l.elements.filter(isRoofElement)));
/** The corners of an outline in a fixed order (the stored order is Clipper's). */
const corners = (ring: readonly { x: number; y: number }[] | undefined) =>
  [...(ring ?? [])].sort((a, b) => a.x - b.x || a.y - b.y);
const topLeft = (ring: readonly { x: number; y: number }[] | undefined) => corners(ring)[0];
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

describe('roof.add (ADR-0024)', () => {
  it('adds a hip roof with the defaults over a shape; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'roof.add', {
      id: 'r1',
      layerId: 'id-3',
      shape: rect(2, 2, 6, 4),
    });
    const c = before.cellSizePx;
    const [roof] = roofs(r.after);
    expect(roofs(r.after)).toHaveLength(1);
    expect(roof).toMatchObject({
      id: 'r1',
      kind: 'roof',
      form: 'hip',
      style: { builtin: 'roof-red-tiles' },
      pitch: 35,
      overhang: 0.2,
      shade: 0.5,
    });
    expect(corners(roof?.outline)).toEqual([
      { x: 2 * c, y: 2 * c },
      { x: 2 * c, y: 6 * c },
      { x: 8 * c, y: 2 * c },
      { x: 8 * c, y: 6 * c },
    ]);
    expect(r.undone).toEqual(before);
  });

  it('gable roofs need a rectangle; L shapes get hip roofs; holes are refused', () => {
    const map = freshMap();
    expect(
      roofs(
        run(map, 'roof.add', { id: 'g', layerId: 'id-3', shape: rect(1, 1, 5, 3), form: 'gable' })
          .state,
      ),
    ).toHaveLength(1);
    const l = {
      type: 'polygon',
      points: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 3 },
        { x: 0, y: 3 },
      ],
    };
    expect(
      runFailing(map, 'roof.add', { id: 'l', layerId: 'id-3', shape: l, form: 'gable' }).message,
    ).toBe('A gable roof needs a rectangular outline; use form "hip" for other shapes.');
    expect(roofs(run(map, 'roof.add', { id: 'l', layerId: 'id-3', shape: l }).state)).toHaveLength(
      1,
    );
    expect(
      runFailing(map, 'roof.add', { id: 'x', layerId: 'nope', shape: rect(0, 0, 2, 2) }).code,
    ).toBe('not_found');
    expect(
      runFailing(map, 'roof.add', { id: 'x', layerId: 'id-3', shape: rect(0, 0, 2, 2), pitch: 80 })
        .code,
    ).toBe('invalid_params');
    expect(
      runFailing(map, 'roof.add', {
        id: 'x',
        layerId: 'id-3',
        shape: rect(0, 0, 2, 2),
        style: { builtin: 'wall-stone' },
      }).code,
    ).toBe('invalid_params');
    const taken = run(map, 'roof.add', { id: 'x', layerId: 'id-3', shape: rect(0, 0, 2, 2) }).state;
    expect(
      runFailing(taken, 'roof.add', { id: 'x', layerId: 'id-3', shape: rect(4, 4, 2, 2) }).code,
    ).toBe('conflict');
  });

  it('takes a pack roof style with the paths of its four parts', () => {
    const style = {
      pack: 'roofs001',
      folder: 'textures/roofs/red',
      parts: {
        tiles: 'textures/roofs/red/tiles.png',
        edge: 'textures/roofs/red/edge.webp',
        ridge: 'textures/roofs/red/ridge.png',
        hip: 'textures/roofs/red/hip.png',
      },
    };
    const m = run(freshMap(), 'roof.add', {
      id: 'r',
      layerId: 'id-3',
      shape: rect(1, 1, 3, 3),
      style,
    }).state;
    const roof = roofs(m)[0];
    expect(roof?.style).toEqual(style);
    if (!roof) throw new Error('no roof');
    expect(roofPartRef(roof.style, 'edge')).toEqual({
      pack: 'roofs001',
      path: 'textures/roofs/red/edge.webp',
    });
    expect(roofPartRef({ builtin: 'roof-slate' }, 'ridge')).toEqual({
      builtin: 'roof-slate-ridge',
    });
  });
});

describe('roof.update and roof.move', () => {
  const base = () =>
    run(freshMap(), 'roof.add', { id: 'r', layerId: 'id-3', shape: rect(2, 2, 6, 4) }).state;

  it('changes the given values in one undo step; gable is checked against the outline', () => {
    const before = base();
    const r = executeAndUndo(before, 'roof.update', {
      id: 'r',
      form: 'gable',
      pitch: 45,
      style: { builtin: 'roof-thatch' },
    });
    expect(roofs(r.after)[0]).toMatchObject({
      form: 'gable',
      pitch: 45,
      style: { builtin: 'roof-thatch' },
    });
    expect(r.undone).toEqual(before);
    expect(runFailing(before, 'roof.update', { id: 'r', pitch: 35 }).code).toBe('no_change');
    expect(runFailing(before, 'roof.update', { id: 'nope', pitch: 40 }).code).toBe('not_found');
    expect(runFailing(before, 'roof.update', { id: 'id-3', pitch: 40 }).code).toBe('not_found');
  });

  it('moves a roof by cells or pixels; undo restores', () => {
    const before = base();
    const r = executeAndUndo(before, 'roof.move', { id: 'r', dx: 1, dy: -1 });
    const c = before.cellSizePx;
    expect(topLeft(roofs(r.after)[0]?.outline)).toEqual({ x: 3 * c, y: 1 * c });
    expect(r.undone).toEqual(before);
    const px = run(before, 'roof.move', { id: 'r', dx: 10, dy: 0, unit: 'px' }).state;
    expect(topLeft(roofs(px)[0]?.outline)).toEqual({ x: 2 * c + 10, y: 2 * c });
  });
});
