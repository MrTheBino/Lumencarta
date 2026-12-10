import { areaOf, ringSelfIntersects, ringsOf } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyInvocation } from '../../src/commands/dispatch';
import { caveArea, caveGrid, roomsLayout } from '../../src/commands/builtin/generators';
import { isRoomElement } from '../../src/elements/structure';
import type { MapState } from '../../src/model/types';
import { executeAndUndo, freshMap, registry, run, runFailing } from '../helpers';

const rooms = (m: MapState) => m.floors[0]?.layers[0]?.elements.filter(isRoomElement) ?? [];
const cave = (params: Record<string, unknown>) => ({
  id: 'cave',
  layerId: 'id-3',
  region: { x: 2, y: 2, width: 14, height: 10 },
  ...params,
});

describe('generate.cave', () => {
  it('adds one cave room inside the region; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'generate.cave', cave({ seed: 3 }));
    const [room] = rooms(r.after);
    expect(room?.polygons).toHaveLength(1);
    expect(areaOf(room?.polygons ?? [])).toBeGreaterThan(256 * 256 * 10);
    expect(r.undone).toEqual(before);
  });

  it('is deterministic: the same seed gives the same cave, another seed another one', () => {
    const a = run(freshMap(), 'generate.cave', cave({ seed: 5 })).state;
    const b = run(freshMap(), 'generate.cave', cave({ seed: 5 })).state;
    const c = run(freshMap(), 'generate.cave', cave({ seed: 6 })).state;
    expect(rooms(a)).toEqual(rooms(b));
    expect(rooms(c)[0]?.polygons).not.toEqual(rooms(a)[0]?.polygons);
  });

  it('merges with a room it touches', () => {
    const withRoom = run(freshMap(), 'room.add', {
      id: 'hall',
      layerId: 'id-3',
      shape: { type: 'rectangle', x: 0, y: 0, width: 30, height: 20 },
    }).state;
    const after = run(withRoom, 'generate.cave', cave({ seed: 1 })).state;
    expect(rooms(after).map((x) => x.id)).toEqual(['hall']);
  });

  it('rejects regions beyond the map, unknown layers and solid rock', () => {
    expect(
      runFailing(
        freshMap(),
        'generate.cave',
        cave({ region: { x: 20, y: 0, width: 14, height: 5 } }),
      ).message,
    ).toMatch(/beyond the map/);
    expect(runFailing(freshMap(), 'generate.cave', cave({ layerId: 'x' })).code).toBe('not_found');
    // Nearly all rock and many rounds in a tiny region: nothing open is left.
    const solid = applyInvocation(registry, freshMap(), {
      type: 'generate.cave',
      params: cave({
        region: { x: 0, y: 0, width: 3, height: 3 },
        fill: 0.7,
        steps: 10,
        resolution: 1,
      }),
    });
    expect(solid.ok ? 'ok' : solid.error.message).toMatch(/solid rock/);
  });

  it('keeps only the largest connected open area of the automaton', () => {
    const { open, width, height } = caveGrid({
      region: { x: 0, y: 0, width: 20, height: 12 },
      fill: 0.5,
      steps: 3,
      resolution: 2,
      seed: 11,
    });
    // Flood fill from the first open square reaches every open square.
    const start = open.indexOf(1);
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length > 0) {
      const i = stack.pop() ?? 0;
      const x = i % width;
      const y = (i - x) / width;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const j = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && open[j] && !seen.has(j)) {
          seen.add(j);
          stack.push(j);
        }
      }
    }
    expect(seen.size).toBe(open.reduce((n, v) => n + v, 0));
  });

  it('stays one piece when smoothing a pinched rock pillar leaves a speck inside it', () => {
    // Found by the property below (seed -1409523261): rock squares touching diagonally form a
    // pinched hole; corner cutting turned the pinch into a tiny separate island.
    const area = caveArea(
      {
        region: { x: 0, y: 0, width: 5, height: 3 },
        fill: 0.3,
        steps: 0,
        resolution: 3,
        seed: -1409523261,
      },
      256,
    );
    expect(area).toHaveLength(1);
    expect(area[0]?.holes.length).toBeGreaterThan(0);
  });

  it('property: every cave is one valid piece inside its region, or a clear error', () => {
    fc.assert(
      fc.property(
        fc.record({
          x: fc.integer({ min: 0, max: 20 }),
          y: fc.integer({ min: 0, max: 12 }),
          width: fc.integer({ min: 3, max: 10 }),
          height: fc.integer({ min: 3, max: 8 }),
          fill: fc.double({ min: 0.3, max: 0.7, noNaN: true }),
          steps: fc.integer({ min: 0, max: 6 }),
          resolution: fc.integer({ min: 1, max: 3 }),
          seed: fc.integer(),
        }),
        ({ x, y, width, height, ...rest }) => {
          const outcome = applyInvocation(registry, freshMap(), {
            type: 'generate.cave',
            params: cave({ region: { x, y, width, height }, ...rest }),
          });
          if (!outcome.ok) {
            expect(outcome.error.message).toMatch(/solid rock/);
            return;
          }
          const [room] = rooms(outcome.state);
          expect(room?.polygons).toHaveLength(1);
          for (const ring of ringsOf(room?.polygons ?? [])) {
            expect(ringSelfIntersects(ring)).toBe(false);
            for (const p of ring) {
              expect(p.x).toBeGreaterThanOrEqual(x * 256);
              expect(p.x).toBeLessThanOrEqual((x + width) * 256);
              expect(p.y).toBeGreaterThanOrEqual(y * 256);
              expect(p.y).toBeLessThanOrEqual((y + height) * 256);
            }
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});

/** Cell edges between a room cell and a corridor cell outside all rooms: where a room is open. */
function openings(layout: NonNullable<ReturnType<typeof roomsLayout>>) {
  const inRoom = (x: number, y: number) =>
    layout.rooms.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
  const inHall = (x: number, y: number) =>
    !inRoom(x, y) &&
    layout.corridors.some((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
  const edges: { a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) {
      if (!inRoom(x, y)) continue;
      if (inHall(x - 1, y)) edges.push({ a: { x, y }, b: { x, y: y + 1 } });
      if (inHall(x + 1, y)) edges.push({ a: { x: x + 1, y }, b: { x: x + 1, y: y + 1 } });
      if (inHall(x, y - 1)) edges.push({ a: { x, y }, b: { x: x + 1, y } });
      if (inHall(x, y + 1)) edges.push({ a: { x, y: y + 1 }, b: { x: x + 1, y: y + 1 } });
    }
  return edges;
}

/** Whether a cell edge lies on one of the door walls (mouths). */
function closed(
  edge: { a: { x: number; y: number }; b: { x: number; y: number } },
  mouths: readonly { a: { x: number; y: number }; b: { x: number; y: number } }[],
): boolean {
  return mouths.some((m) =>
    m.a.x === m.b.x
      ? edge.a.x === edge.b.x &&
        edge.a.x === m.a.x &&
        Math.min(edge.a.y, edge.b.y) >= Math.min(m.a.y, m.b.y) &&
        Math.max(edge.a.y, edge.b.y) <= Math.max(m.a.y, m.b.y)
      : edge.a.y === edge.b.y &&
        edge.a.y === m.a.y &&
        Math.min(edge.a.x, edge.b.x) >= Math.min(m.a.x, m.b.x) &&
        Math.max(edge.a.x, edge.b.x) <= Math.max(m.a.x, m.b.x),
  );
}

describe('generate.rooms', () => {
  const complex = (params: Record<string, unknown>) => ({
    id: 'crypt',
    layerId: 'id-3',
    region: { x: 1, y: 1, width: 28, height: 18 },
    ...params,
  });
  const elements = (m: MapState) => m.floors[0]?.layers[0]?.elements ?? [];

  it('adds rooms joined by corridors as one room, with doors in walls across the mouths; undo restores exactly', () => {
    const before = freshMap();
    const r = executeAndUndo(before, 'generate.rooms', complex({ rooms: 5, seed: 3 }));
    const kinds = elements(r.after).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'room')).toHaveLength(1);
    const doors = kinds.filter((k) => k === 'portal').length;
    expect(doors).toBeGreaterThanOrEqual(4); // at least one per tree corridor
    expect(kinds.filter((k) => k === 'wall')).toHaveLength(doors);
    expect(rooms(r.after)[0]?.polygons).toHaveLength(1);
    expect(r.undone).toEqual(before);
  });

  it('is deterministic for a seed; doors: false leaves the corridors open', () => {
    const a = run(freshMap(), 'generate.rooms', complex({ seed: 9 })).state;
    const b = run(freshMap(), 'generate.rooms', complex({ seed: 9 })).state;
    expect(elements(a)).toEqual(elements(b));
    const open = run(freshMap(), 'generate.rooms', complex({ seed: 9, doors: false })).state;
    expect(elements(open).map((e) => e.kind)).toEqual(['room']);
  });

  it('explains what does not fit', () => {
    expect(
      runFailing(freshMap(), 'generate.rooms', complex({ rooms: 40, minSize: 8, maxSize: 8 }))
        .message,
    ).toMatch(/do not fit/);
    expect(runFailing(freshMap(), 'generate.rooms', complex({ corridorWidth: 2 })).message).toMatch(
      /corridorWidth/,
    );
    expect(
      runFailing(freshMap(), 'generate.rooms', complex({ minSize: 5, maxSize: 4 })).message,
    ).toMatch(/maxSize/);
    expect(
      runFailing(
        freshMap(),
        'generate.rooms',
        complex({ region: { x: 10, y: 0, width: 28, height: 5 } }),
      ).message,
    ).toMatch(/beyond the map/);
  });

  it('closes the whole opening where a corridor runs along a room side (crypt of P9-08)', () => {
    // The acceptance crypt (region 1,1 26 × 18, 5 rooms of 4–8, seed 3): a corridor ran up along
    // the left side of the top-left room for 2 cells, but the door wall covered only 1.
    const layout = roomsLayout({
      region: { x: 1, y: 1, width: 26, height: 18 },
      rooms: 5,
      minSize: 4,
      maxSize: 8,
      corridorWidth: 1,
      seed: 3,
    });
    if (!layout) throw new Error('no layout');
    expect(openings(layout).filter((e) => !closed(e, layout.mouths))).toEqual([]);
  });

  it('property: rooms apart and inside the region, all connected, every door on a room side', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 7 }),
        fc.integer({ min: 3, max: 5 }),
        fc.integer(),
        (count, minSize, seed) => {
          const layout = roomsLayout({
            region: { x: 1, y: 1, width: 28, height: 18 },
            rooms: count,
            minSize,
            maxSize: minSize + 2,
            corridorWidth: 1,
            seed,
          });
          if (!layout) return;
          expect(layout.rooms).toHaveLength(count);
          layout.rooms.forEach((q, i) => {
            expect(q.x).toBeGreaterThanOrEqual(2);
            expect(q.y).toBeGreaterThanOrEqual(2);
            expect(q.x + q.w).toBeLessThanOrEqual(28);
            expect(q.y + q.h).toBeLessThanOrEqual(18);
            for (const o of layout.rooms.slice(i + 1))
              expect(
                q.x + q.w + 1 <= o.x ||
                  o.x + o.w + 1 <= q.x ||
                  q.y + q.h + 1 <= o.y ||
                  o.y + o.h + 1 <= q.y,
              ).toBe(true);
          });
          for (const m of layout.mouths) {
            const onSide = layout.rooms.some(
              (q) =>
                (m.a.x === m.b.x &&
                  (m.a.x === q.x || m.a.x === q.x + q.w) &&
                  m.a.y >= q.y &&
                  m.b.y <= q.y + q.h) ||
                (m.a.y === m.b.y &&
                  (m.a.y === q.y || m.a.y === q.y + q.h) &&
                  m.a.x >= q.x &&
                  m.b.x <= q.x + q.w),
            );
            expect(onSide).toBe(true);
          }
          // Every opening between a room and a corridor is closed by a door wall.
          expect(openings(layout).filter((e) => !closed(e, layout.mouths))).toEqual([]);
          const state = applyInvocation(registry, freshMap(), {
            type: 'generate.rooms',
            params: complex({ rooms: count, minSize, maxSize: minSize + 2, seed }),
          });
          expect(state.ok).toBe(true);
          if (state.ok) expect(rooms(state.state)[0]?.polygons).toHaveLength(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
