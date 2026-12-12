import { describe, expect, it } from 'vitest';
import { wallLines } from '../../src/elements/wall-lines';
import type { MapState } from '../../src/model/types';
import { freshMap, run } from '../helpers';

const C = 256;
const floorOf = (m: MapState) => {
  const f = m.floors[0];
  if (!f) throw new Error('no floor');
  return f;
};
/** A 6 × 4 cell room at (1, 1): door on top, window on the right, secret door at the bottom. */
function room(): MapState {
  let m = run(freshMap(), 'room.add', {
    id: 'r',
    layerId: 'id-3',
    shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
  }).state;
  m = run(m, 'door.place', { id: 'd', layerId: 'id-3', near: { x: 4, y: 1 } }).state;
  m = run(m, 'window.place', { id: 'w', layerId: 'id-3', near: { x: 7, y: 3 } }).state;
  return run(m, 'door.place', {
    id: 's',
    layerId: 'id-3',
    near: { x: 4, y: 5 },
    portal: 'secret-door',
  }).state;
}
const length = (pieces: ReturnType<typeof wallLines>['pieces']) =>
  pieces.reduce((sum, { points, closed }) => {
    const n = points.length;
    for (let i = 0; i < n - (closed ? 0 : 1); i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      if (a && b) sum += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return sum;
  }, 0);
const width = (c: { a: { x: number; y: number }; b: { x: number; y: number } }) =>
  Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);

describe('wallLines (UI-28)', () => {
  it('cuts the walls at doors and windows; a secret door leaves its wall whole', () => {
    const { pieces, chords, secrets } = wallLines(floorOf(room()));
    expect(chords.map((c) => c.portal.id).sort()).toEqual(['d', 'w']);
    expect(secrets.map((c) => c.portal.id)).toEqual(['s']);
    const gaps = chords.reduce((sum, c) => sum + width(c), 0);
    expect(length(pieces)).toBeCloseTo(20 * C - gaps, 6);
  });

  it('with cutSecretDoors the secret door cuts too and keeps its kind', () => {
    const { pieces, chords, secrets } = wallLines(floorOf(room()), { cutSecretDoors: true });
    expect(secrets).toEqual([]);
    expect(chords.find((c) => c.portal.id === 's')?.portal.portal).toBe('secret-door');
    const gaps = chords.reduce((sum, c) => sum + width(c), 0);
    expect(length(pieces)).toBeCloseTo(20 * C - gaps, 6);
  });

  it('leaves out hidden layers', () => {
    const hidden = run(room(), 'layer.setVisible', { id: 'id-3', visible: false }).state;
    expect(wallLines(floorOf(hidden))).toEqual({ pieces: [], chords: [], secrets: [] });
  });
});
