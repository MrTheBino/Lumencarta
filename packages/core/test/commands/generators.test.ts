import { areaOf, ringSelfIntersects, ringsOf } from '@lumencarta/geometry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyInvocation } from '../../src/commands/dispatch';
import { caveGrid } from '../../src/commands/builtin/generators';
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
