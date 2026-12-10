import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { extendEnds, wallDrawOrder, wallJunctions, type WallLine } from '../src/wall-junctions';

const room: WallLine = {
  id: 'room',
  closed: true,
  points: [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 800 },
    { x: 0, y: 800 },
  ],
};
const line = (id: string, ...pts: [number, number][]): WallLine => ({
  id,
  closed: false,
  points: pts.map(([x, y]) => ({ x, y })),
});

describe('wallJunctions', () => {
  it('a wall ending on a room wall is a tee at that end, a cap at its free end', () => {
    const j = wallJunctions([room, line('w', [400, 0], [400, 300])], 20);
    expect(j.get('w')).toEqual({ start: { kind: 'tee', host: 'room' }, end: { kind: 'cap' } });
    expect(j.has('room')).toBe(false); // closed lines have no ends
  });

  it('within the tolerance only; the nearest host wins', () => {
    expect(wallJunctions([room, line('w', [400, 25], [400, 300])], 20).get('w')?.start).toEqual({
      kind: 'cap',
    });
    const j = wallJunctions(
      [room, line('a', [0, 400], [600, 400]), line('w', [300, 395], [300, 0])],
      20,
    );
    expect(j.get('w')).toEqual({
      start: { kind: 'tee', host: 'a' },
      end: { kind: 'tee', host: 'room' },
    });
  });

  it('two walls ending in one point are a corner; the later one is drawn over', () => {
    const j = wallJunctions([line('a', [0, 0], [500, 0]), line('b', [500, 2], [500, 400])], 5);
    expect(j.get('a')?.end).toEqual({ kind: 'corner', other: 'b', over: false });
    expect(j.get('b')?.start).toEqual({ kind: 'corner', other: 'a', over: true });
    expect(j.get('a')?.start).toEqual({ kind: 'cap' });
  });

  it('crossing walls keep their caps (they do not end on each other)', () => {
    const j = wallJunctions([line('a', [0, 200], [600, 200]), line('b', [300, 0], [300, 500])], 10);
    expect(j.get('a')).toEqual({ start: { kind: 'cap' }, end: { kind: 'cap' } });
    expect(j.get('b')).toEqual({ start: { kind: 'cap' }, end: { kind: 'cap' } });
  });

  it('property: an end is a tee or corner exactly when another wall is within the tolerance', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -60, max: 60 }),
        fc.integer({ min: 100, max: 900 }),
        (dy, x) => {
          const j = wallJunctions([room, line('w', [x, dy], [x, 400])], 20);
          expect(j.get('w')?.start.kind).toBe(Math.abs(dy) <= 20 ? 'tee' : 'cap');
        },
      ),
    );
  });
});

describe('wallDrawOrder', () => {
  it('draws a wall before the walls it ends on and before the corner wall drawn over it', () => {
    const lines = [line('host', [0, 300], [800, 300]), line('stub', [400, 300], [400, 0])];
    // "stub" ends on "host": it must come first even though it is later in the layer.
    const j = wallJunctions([...lines].reverse(), 5);
    expect(wallDrawOrder(['host', 'stub'], j)).toEqual(['stub', 'host']);
    const corner = wallJunctions([line('a', [0, 0], [500, 0]), line('b', [500, 0], [500, 400])], 5);
    expect(wallDrawOrder(['a', 'b'], corner)).toEqual(['a', 'b']);
    expect(wallDrawOrder(['b', 'a'], corner)).toEqual(['a', 'b']);
  });

  it('keeps the original order for walls without junctions and for cycles', () => {
    const j = wallJunctions([line('x', [0, 0], [10, 0]), line('y', [50, 50], [60, 50])], 1);
    expect(wallDrawOrder(['y', 'x'], j)).toEqual(['y', 'x']);
    const cycle = new Map([
      ['p', { start: { kind: 'tee' as const, host: 'q' }, end: { kind: 'cap' as const } }],
      ['q', { start: { kind: 'tee' as const, host: 'p' }, end: { kind: 'cap' as const } }],
    ]);
    expect(wallDrawOrder(['p', 'q'], cycle)).toEqual(['p', 'q']);
  });
});

describe('extendEnds', () => {
  it('prolongs the chosen ends along their segments', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(extendEnds(pts, true, false, 10)).toEqual([{ x: -10, y: 0 }, pts[1], pts[2]]);
    expect(extendEnds(pts, false, true, 10)).toEqual([pts[0], pts[1], { x: 100, y: 110 }]);
    expect(extendEnds(pts, false, false, 10)).toEqual(pts);
    expect(extendEnds([{ x: 1, y: 1 }], true, true, 10)).toEqual([{ x: 1, y: 1 }]);
    expect(
      extendEnds(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        true,
        true,
        10,
      ),
    ).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ]);
  });
});
