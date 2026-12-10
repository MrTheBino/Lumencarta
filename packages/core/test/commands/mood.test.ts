import { describe, expect, it } from 'vitest';
import { isPaintElement, PAINT_PER_CELL, type PaintElement } from '../../src/elements/paint';
import type { MapState } from '../../src/model/types';
import { SplatRaster } from '../../src/terrain/raster';
import { executeAndUndo, freshMap, run, runFailing } from '../helpers';

const paints = (m: MapState) => m.floors[0]?.layers[0]?.elements.filter(isPaintElement) ?? [];
/** Painted strength (0–255) at a map point given in cells. */
function strengthAt(m: MapState, p: PaintElement, x: number, y: number): number {
  const r = new SplatRaster(m.widthCells, m.heightCells, 2, p.tiles, PAINT_PER_CELL);
  return r.get(Math.floor(x * PAINT_PER_CELL), Math.floor(y * PAINT_PER_CELL))[1] ?? 0;
}
const stroke = {
  id: 'p',
  layerId: 'id-3',
  points: [
    { x: 2, y: 2 },
    { x: 6, y: 2 },
  ],
  size: 1,
  softness: 0,
  fray: 0,
};

describe('paint.stroke (mood brush)', () => {
  it('paints darken in its default colour into a new element; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'paint.stroke', { ...stroke, id: 'g', strength: 1 });
    const [paint] = paints(r.after);
    expect(paint).toMatchObject({
      id: 'g',
      kind: 'paint',
      mode: 'darken',
      color: '0e1018',
      opacity: 1,
    });
    if (!paint) throw new Error('no paint');
    expect(strengthAt(r.after, paint, 4, 2)).toBe(255);
    expect(strengthAt(r.after, paint, 4, 5)).toBe(0);
    expect(r.undone).toEqual(before);
  });

  it('strokes of the same mode and colour add up in one element; others get their own', () => {
    let m = run(freshMap(), 'paint.stroke', { ...stroke, id: 'a', strength: 0.5 }).state;
    m = run(m, 'paint.stroke', { ...stroke, id: 'b', strength: 0.5 }).state;
    expect(paints(m).map((p) => p.id)).toEqual(['a']);
    const [a] = paints(m);
    if (!a) throw new Error('no paint');
    expect(strengthAt(m, a, 4, 2)).toBeGreaterThan(180); // two half strokes
    m = run(m, 'paint.stroke', { ...stroke, id: 'c', mode: 'tint', color: '804020' }).state;
    expect(paints(m).map((p) => [p.id, p.mode, p.color])).toEqual([
      ['a', 'darken', '0e1018'],
      ['c', 'tint', '804020'],
    ]);
  });

  it('erasing removes paint of every kind there; empty paint elements go; undo is exact', () => {
    let m = run(freshMap(), 'paint.stroke', { ...stroke, id: 'a', strength: 1 }).state;
    m = run(m, 'paint.stroke', { ...stroke, id: 'c', mode: 'lighten', strength: 1 }).state;
    const r = executeAndUndo(m, 'paint.stroke', {
      id: 'e',
      layerId: 'id-3',
      points: [
        { x: 0, y: 2 },
        { x: 10, y: 2 },
      ],
      size: 3,
      softness: 0,
      fray: 0,
      strength: 1,
      erase: true,
    });
    expect(paints(r.after)).toEqual([]);
    expect(r.undone).toEqual(m);
    expect(runFailing(freshMap(), 'paint.stroke', { ...stroke, erase: true }).code).toBe(
      'no_change',
    );
  });

  it('fails clearly for an unknown layer and a used ID', () => {
    expect(runFailing(freshMap(), 'paint.stroke', { ...stroke, layerId: 'nope' }).code).toBe(
      'not_found',
    );
    expect(runFailing(freshMap(), 'paint.stroke', { ...stroke, id: 'id-3' }).code).toBe('conflict');
  });
});

describe('paint.fill and paint.update', () => {
  it('fills a shape or a room with a soft edge; undo restores exactly', () => {
    const before = run(freshMap(), 'room.add', {
      id: 'room',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
    }).state;
    const r = executeAndUndo(before, 'paint.fill', {
      id: 'g',
      layerId: 'id-3',
      roomId: 'room',
      softEdge: 1,
      strength: 1,
    });
    const [paint] = paints(r.after);
    if (!paint) throw new Error('no paint');
    expect(strengthAt(r.after, paint, 4, 3)).toBe(255); // inside, past the soft edge
    expect(strengthAt(r.after, paint, 1.1, 3)).toBeLessThan(128); // near the edge
    expect(strengthAt(r.after, paint, 9, 9)).toBe(0); // outside
    expect(r.undone).toEqual(before);
    expect(
      runFailing(before, 'paint.fill', {
        id: 'f',
        layerId: 'id-3',
        roomId: 'room',
        shape: { type: 'rectangle', x: 0, y: 0, width: 1, height: 1 },
      }).code,
    ).toBe('invalid_params');
    expect(
      runFailing(before, 'paint.fill', { id: 'f', layerId: 'id-3', roomId: 'nope' }).code,
    ).toBe('not_found');
  });

  it('changes mode, colour and opacity; undo restores exactly', () => {
    const m = run(freshMap(), 'paint.stroke', { ...stroke, id: 'a' }).state;
    const r = executeAndUndo(m, 'paint.update', {
      id: 'a',
      mode: 'tint',
      color: '336633',
      opacity: 0.5,
    });
    expect(paints(r.after)[0]).toMatchObject({ mode: 'tint', color: '336633', opacity: 0.5 });
    expect(r.undone).toEqual(m);
    expect(runFailing(m, 'paint.update', { id: 'nope', opacity: 0.5 }).code).toBe('not_found');
    expect(runFailing(m, 'paint.update', { id: 'a', opacity: 1 }).code).toBe('no_change');
  });
});
