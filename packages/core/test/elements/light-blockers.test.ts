import { visibilityPolygon, pointInRing } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import { lightBlockers } from '../../src/elements/light-blockers';
import type { MapState } from '../../src/model/types';
import { freshMap, run } from '../helpers';

const floorOf = (m: MapState) => {
  const f = m.floors[0];
  if (!f) throw new Error('no floor');
  return f;
};
/** A 6 × 4 cell room at (1, 1) with a door on the top wall and a window on the right wall. */
function room(doorState: 'closed' | 'open' = 'closed') {
  let m = run(freshMap(), 'room.add', {
    id: 'r',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
  }).state;
  m = run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 1 } }).state;
  m = run(m, 'window.place', { id: 'w', layerId: 'id-3', near: { x: 7, y: 3 } }).state;
  if (doorState === 'open') m = run(m, 'layer.patchElements', patchBake(m)).state;
  return m;
}
/** Sets the door's bake state to open (no command yet: built as a patch). */
function patchBake(m: MapState) {
  const door = m.floors[0]?.layers[0]?.elements.find((e) => e.id === 'd');
  const index = m.floors[0]?.layers[0]?.elements.findIndex((e) => e.id === 'd') ?? 0;
  return {
    layerId: 'id-3',
    remove: ['d'],
    insert: [{ index, element: { ...door, bakeState: 'open' } }],
  };
}

describe('lightBlockers', () => {
  it('a closed door blocks light, a window lets it through (phase 8 "Done when")', () => {
    const m = room();
    const blockers = lightBlockers(floorOf(m));
    const lit = visibilityPolygon({ x: 4 * 256 + 3, y: 3 * 256 + 5 }, 5 * 256, blockers);
    // Outside the window (right of x = 7 cells, at the window's height): lit.
    expect(pointInRing(lit, { x: 8 * 256, y: 3 * 256 })).toBe(true);
    // Outside the closed door (above y = 1 cell, at the door): dark.
    expect(pointInRing(lit, { x: 4 * 256, y: 0.5 * 256 })).toBe(false);
    // Outside a plain wall: dark.
    expect(pointInRing(lit, { x: 2 * 256, y: 5.5 * 256 })).toBe(false);
  });

  it('a door baked open leaves its gap; secret doors and hidden layers', () => {
    const open = room('open');
    const lit = visibilityPolygon(
      { x: 4 * 256 + 3, y: 3 * 256 + 5 },
      5 * 256,
      lightBlockers(floorOf(open)),
    );
    expect(pointInRing(lit, { x: 4 * 256, y: 0.5 * 256 })).toBe(true);
    // A secret door keeps the wall closed.
    let m = run(freshMap(), 'room.add', {
      id: 'r',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
    }).state;
    m = run(m, 'door.place', {
      id: 's',
      layerId: 'id-3',
      near: { x: 4, y: 1 },
      portal: 'secret-door',
    }).state;
    const secret = visibilityPolygon(
      { x: 4 * 256 + 3, y: 3 * 256 + 5 },
      5 * 256,
      lightBlockers(floorOf(m)),
    );
    expect(pointInRing(secret, { x: 4 * 256, y: 0.5 * 256 })).toBe(false);
    const hidden = run(m, 'layer.setVisible', { id: 'id-3', visible: false }).state;
    expect(lightBlockers(floorOf(hidden))).toEqual([]);
    // A free wall blocks along its points.
    const wall = run(freshMap(), 'wall.draw', {
      id: 'w',
      layerId: 'id-3',
      points: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 1 },
      ],
    }).state;
    expect(lightBlockers(floorOf(wall))).toHaveLength(1);
  });
});
