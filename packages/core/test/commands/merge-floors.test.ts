import { areaOf } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import { isPatternElement } from '../../src/elements/pattern';
import { isRoomElement } from '../../src/elements/structure';
import type { Element, MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, run } from '../helpers';

// UI-9: merged rooms keep the floors of their parts as floor fills.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const elements = (m: MapState): readonly Element[] => m.floors[0]?.layers[0]?.elements ?? [];
const cell = 256 * 256;
const slate = { builtin: 'floor-cave' };
const wood = { builtin: 'floor-wood' };

function twoRooms(): MapState {
  let m = freshMap();
  m = run(m, 'room.add', { id: 'left', layerId: 'id-3', shape: rect(1, 1, 3, 4) }).state;
  return run(m, 'room.add', {
    id: 'right',
    layerId: 'id-3',
    shape: rect(7, 1, 3, 4),
    floor: wood,
  }).state;
}

describe('merging rooms keeps their floors (UI-9)', () => {
  it('a corridor joining rooms with other floors keeps each floor; undo restores exactly', () => {
    const before = twoRooms();
    const r = executeAndUndo(before, 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 2, 3, 1),
      floor: slate,
    });
    const [room] = elements(r.after).filter(isRoomElement);
    expect(room).toMatchObject({ id: 'left', floor: { builtin: 'floor-flagstone' } });
    const fills = elements(r.after).filter(isPatternElement);
    expect(fills.map((f) => [f.id, f.texture])).toEqual([
      ['hall-floor-1', wood],
      ['hall-floor-2', slate],
    ]);
    expect(areaOf(fills[0]?.polygons ?? [])).toBe(3 * 4 * cell); // the right room
    expect(areaOf(fills[1]?.polygons ?? [])).toBe(3 * cell); // the corridor
    // Right over the room's floor: directly after it in the layer.
    expect(
      elements(r.after)
        .map((e) => e.id)
        .slice(0, 3),
    ).toEqual(['left', 'hall-floor-1', 'hall-floor-2']);
    expect(r.undone).toEqual(before);
  });

  it('parts with the room floor need no fill; an overlap belongs to the earlier room', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'a',
      layerId: 'id-3',
      shape: rect(1, 1, 3, 3),
    }).state;
    m = run(m, 'room.add', { id: 'b', layerId: 'id-3', shape: rect(3, 1, 3, 3) }).state;
    expect(elements(m).filter(isPatternElement)).toEqual([]);
    // A wooden room overlapping it: only the part outside the room gets wood.
    m = run(m, 'room.add', {
      id: 'c',
      layerId: 'id-3',
      shape: rect(5, 1, 3, 3),
      floor: wood,
    }).state;
    const [fill] = elements(m).filter(isPatternElement);
    expect(areaOf(fill?.polygons ?? [])).toBe(2 * 3 * cell);
  });

  it('a part without floor gets no fill', () => {
    const m = run(twoRooms(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 2, 3, 1),
      floor: null,
    }).state;
    expect(
      elements(m)
        .filter(isPatternElement)
        .map((f) => f.texture),
    ).toEqual([wood]);
  });
});
