import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hostLine, isPortalElement, portalCentre } from '../../src/elements/portal';
import { isRoomElement, isWallElement } from '../../src/elements/structure';
import type { Element, MapState } from '../../src/model/types';
import { applyInvocation } from '../../src/commands/dispatch';
import { executeAndUndo, freshMap, registry, run } from '../helpers';

// UI-8: a corridor drawn from door to door keeps the doors.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});
const elements = (m: MapState): readonly Element[] => m.floors[0]?.layers[0]?.elements ?? [];
const doors = (m: MapState) => elements(m).filter(isPortalElement);
/** Map pixels of a door's centre. */
const centreOf = (m: MapState, id: string) => {
  const door = doors(m).find((d) => d.id === id);
  const host = elements(m).find((e) => e.id === door?.host.element);
  const line = door ? hostLine(host, door.host.ring) : undefined;
  return door && line ? portalCentre(line, door.at) : undefined;
};

/** Rooms at cells 1–4 and 7–10 (3 × 4 cells each), doors facing each other at y = 3. */
function twoRooms(): MapState {
  let m = freshMap();
  m = run(m, 'room.add', { id: 'left', layerId: 'id-3', shape: rect(1, 1, 3, 4) }).state;
  m = run(m, 'room.add', {
    id: 'right',
    layerId: 'id-3',
    shape: rect(7, 1, 3, 4),
    wall: { builtin: 'wall-wood' },
  }).state;
  m = run(m, 'door.place', { id: 'd1', layerId: 'id-3', near: { x: 4, y: 3 } }).state;
  m = run(m, 'door.place', {
    id: 'd2',
    layerId: 'id-3',
    near: { x: 7, y: 3 },
    texture: { builtin: 'door-double' },
    portal: 'secret-door',
  }).state;
  return m;
}

describe('room.add with keepDoors (UI-8)', () => {
  it('a corridor from door to door keeps both doors in wall pieces; undo restores exactly', () => {
    const before = twoRooms();
    const r = executeAndUndo(before, 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 2.5, 3, 1),
      keepDoors: true,
    });
    expect(elements(r.after).filter(isRoomElement)).toHaveLength(1); // merged
    // The doors stay where they were, with every property, on new free walls.
    for (const id of ['d1', 'd2']) {
      const old = doors(before).find((d) => d.id === id);
      const now = doors(r.after).find((d) => d.id === id);
      // Everything but the host and the distance along it stays.
      for (const key of [
        'kind',
        'width',
        'texture',
        'portal',
        'state',
        'bakeState',
        'flip',
      ] as const)
        expect(now?.[key]).toEqual(old?.[key]);
      expect(now?.host.ring).toBe(0);
      const a = centreOf(before, id);
      const b = centreOf(r.after, id);
      expect(b?.x).toBeCloseTo(a?.x ?? NaN, 6);
      expect(b?.y).toBeCloseTo(a?.y ?? NaN, 6);
    }
    // One wall piece across each opening (the corridor's width), in its room's wall texture.
    const walls = elements(r.after).filter(isWallElement);
    expect(walls).toEqual([
      expect.objectContaining({
        id: 'hall-door-wall-1',
        points: [
          { x: 1024, y: 640 },
          { x: 1024, y: 896 },
        ],
        wall: { builtin: 'wall-stone' },
      }),
      expect.objectContaining({
        id: 'hall-door-wall-2',
        wall: { builtin: 'wall-wood' },
      }),
    ]);
    const ys = walls[1]?.points.map((p) => p.y).sort((x, y) => x - y);
    expect(walls[1]?.points.every((p) => p.x === 1792)).toBe(true);
    expect(ys).toEqual([512, 1024]); // the double door (2 cells) is wider than the corridor
    expect(r.undone).toEqual(before);
  });

  it('without keepDoors the seam is open and its doors go, as before', () => {
    const after = run(twoRooms(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 2.5, 3, 1),
    }).state;
    expect(doors(after)).toEqual([]);
    expect(elements(after).filter(isWallElement)).toEqual([]);
  });

  it('a wider corridor gives a wider wall piece; a narrower one at least the door', () => {
    const wide = run(twoRooms(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 1.5, 3, 3),
      keepDoors: true,
    }).state;
    const span = (m: MapState) =>
      elements(m)
        .filter(isWallElement)
        .map((w) => Math.abs((w.points[1]?.y ?? 0) - (w.points[0]?.y ?? 0)));
    expect(span(wide)).toEqual([768, 768]);
    const narrow = run(twoRooms(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(4, 2.75, 3, 0.5),
      keepDoors: true,
    }).state;
    const width = doors(narrow)[0]?.width ?? 0;
    for (const s of span(narrow)) expect(s).toBeGreaterThanOrEqual(width - 1e-9);
    expect(doors(narrow).map((d) => d.id)).toEqual(['d1', 'd2']);
  });

  it('a corridor that reaches into the rooms keeps the doors too (report of 2026-12-10)', () => {
    // The corridor overlaps each room by half a cell, as one draws to be sure it connects.
    const after = run(twoRooms(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: rect(3.5, 2.5, 4, 1),
      keepDoors: true,
    }).state;
    expect(doors(after).map((d) => d.id)).toEqual(['d1', 'd2']);
    expect(centreOf(after, 'd1')).toEqual({ x: 1024, y: 768 });
  });

  it('says which doors went when merging removed them', () => {
    const r = applyInvocation(registry, twoRooms(), {
      type: 'room.add',
      params: { id: 'hall', layerId: 'id-3', shape: rect(4, 2.5, 3, 1) },
    });
    expect(r.ok && r.notes).toEqual([
      expect.stringMatching(/2 doors or windows were removed.*"d1", "d2".*keepDoors/),
    ]);
    const kept = applyInvocation(registry, twoRooms(), {
      type: 'room.add',
      params: { id: 'hall', layerId: 'id-3', shape: rect(4, 2.5, 3, 1), keepDoors: true },
    });
    expect(kept.ok && kept.notes).toBeUndefined();
  });

  it('a merged room keeps the textures of the room it merges into', () => {
    let m = run(freshMap(), 'room.add', {
      id: 'a',
      layerId: 'id-3',
      shape: rect(1, 1, 3, 3),
      wall: { builtin: 'wall-wood' },
      floor: null,
    }).state;
    m = run(m, 'room.add', { id: 'b', layerId: 'id-3', shape: rect(4, 1, 2, 2) }).state;
    expect(elements(m).filter(isRoomElement)).toEqual([
      expect.objectContaining({ id: 'a', wall: { builtin: 'wall-wood' }, floor: null }),
    ]);
  });

  it('property: wherever the corridor meets the door wall, the door keeps its place; undo is exact', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }).map((n) => 1.25 + n * 0.25), // corridor top, cells
        fc.integer({ min: 2, max: 8 }).map((n) => n * 0.25), // corridor height, cells
        (top, height) => {
          const before = twoRooms();
          const shape = rect(4, top, 3, Math.min(height, 5 - top));
          const r = executeAndUndo(before, 'room.add', {
            id: 'hall',
            layerId: 'id-3',
            shape,
            keepDoors: true,
          });
          expect(r.undone).toEqual(before);
          // The door is kept when the corridor meets its wall at its centre.
          const covers = top < 3 && top + shape.height > 3;
          for (const id of ['d1', 'd2']) {
            const kept = doors(r.after).some((d) => d.id === id);
            if (covers) {
              expect(kept).toBe(true);
              expect(centreOf(r.after, id)?.y).toBeCloseTo(768, 6);
            }
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});
