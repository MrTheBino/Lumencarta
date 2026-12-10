import fc from 'fast-check';
import { pointInArea, rooms, type MapState } from '@lumencarta/plugin-api';
import { applyBuiltin, exampleMap, runCommand } from '@lumencarta/plugin-api/testing';
import { describe, expect, it } from 'vitest';
import { plugin } from '../src/index';

const asset = { pack: 'example-pack', path: 'textures/objects/pressure_plate.png' };

/** The trap assets (the example map has other objects too). */
const traps = (map: MapState) =>
  map.floors
    .flatMap((f) => f.layers.flatMap((l) => l.elements))
    .filter((e) => e.kind === 'asset' && e['path'] === asset.path);

/** The example map (room id-8: cells 2–5 × 2–4) plus a second room (cells 10–17 × 8–13). */
function twoRooms(): MapState {
  return applyBuiltin(exampleMap(), 'room.add', {
    layerId: 'id-3',
    id: 'big',
    shape: { type: 'rectangle', x: 10, y: 8, width: 8, height: 6 },
  });
}

describe('random-traps scatter', () => {
  it('places traps on free floor cells inside rooms, one undo-able result', async () => {
    const map = exampleMap();
    const result = await runCommand(plugin, 'scatter', map, {
      layerId: 'id-3',
      asset,
      count: 3,
      minDistance: 1,
      seed: 7,
    });
    const placed = traps(result);
    expect(placed).toHaveLength(3);
    const room = rooms(map)[0];
    for (const trap of placed) {
      expect(trap).toMatchObject({ kind: 'asset', ...asset, scale: 1, shadow: 'none' });
      expect(
        pointInArea(room?.polygons ?? [], { x: Number(trap['x']), y: Number(trap['y']) }),
      ).toBe(true);
      expect([0, 90, 180, 270]).toContain(trap['rotation']);
    }
  });

  it('is repeatable with a seed', async () => {
    const run = (seed: number) =>
      runCommand(plugin, 'scatter', twoRooms(), { layerId: 'id-3', asset, count: 4, seed });
    const positions = async (seed: number) =>
      traps(await run(seed)).map((t) => [t['x'], t['y'], t['rotation']]);
    expect(await positions(3)).toEqual(await positions(3));
    expect(await positions(3)).not.toEqual(await positions(4));
  });

  it('property: traps stay inside the chosen rooms, off walls, apart and off other objects', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 0, max: 3 }),
        fc.boolean(),
        fc.integer(),
        async (count, minDistance, onlyBig, seed) => {
          const map = twoRooms();
          const cell = map.cellSizePx;
          let result: MapState;
          try {
            result = await runCommand(plugin, 'scatter', map, {
              layerId: 'id-3',
              asset,
              count,
              minDistance,
              seed,
              ...(onlyBig && { roomIds: ['big'] }),
            });
          } catch (error) {
            expect(String(error)).toMatch(/trap\(s\) fit/);
            return;
          }
          const placed = traps(result).map((t) => ({ x: Number(t['x']), y: Number(t['y']) }));
          expect(placed).toHaveLength(count);
          const allowed = rooms(map).filter((r) => !onlyBig || r.id === 'big');
          for (const p of placed) {
            // The centre of a cell, inside an allowed room, with room to the walls.
            expect((p.x / cell) % 1).toBeCloseTo(0.5);
            expect(
              allowed.some((r) => pointInArea(r.polygons, { x: p.x - 0.4 * cell, y: p.y })),
            ).toBe(true);
            expect(
              allowed.some((r) =>
                pointInArea(r.polygons, { x: p.x + 0.4 * cell, y: p.y + 0.4 * cell }),
              ),
            ).toBe(true);
          }
          for (const [i, a] of placed.entries())
            for (const b of placed.slice(i + 1))
              expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(
                minDistance * cell - 1e-6,
              );
        },
      ),
      { numRuns: 60 },
    );
  });

  it('keeps off cells that already hold an object', async () => {
    let map = exampleMap();
    // Fill every floor cell of the room but one (cells 2–5 × 2–4, the free one is 5,4).
    for (let x = 2; x <= 5; x++)
      for (let y = 2; y <= 4; y++)
        if (x !== 5 || y !== 4)
          map = applyBuiltin(map, 'asset.place', {
            layerId: 'id-3',
            id: `crate-${String(x)}-${String(y)}`,
            pack: 'example-pack',
            path: 'textures/objects/crate.png',
            x: (x + 0.5) * 256,
            y: (y + 0.5) * 256,
          });
    const result = await runCommand(plugin, 'scatter', map, {
      layerId: 'id-3',
      asset,
      count: 1,
      seed: 1,
    });
    expect(traps(result)).toEqual([expect.objectContaining({ x: 5.5 * 256, y: 4.5 * 256 })]);
  });

  it('explains why it cannot place traps', async () => {
    const map = exampleMap();
    await expect(
      runCommand(plugin, 'scatter', map, { layerId: 'id-3', asset, count: 50, seed: 1 }),
    ).rejects.toThrow(/Only \d+ trap\(s\) fit \(12 free floor cells, 2 cells apart\)/);
    await expect(runCommand(plugin, 'scatter', map, { layerId: 'nope', asset })).rejects.toThrow(
      'No layer with ID "nope".',
    );
    await expect(
      runCommand(plugin, 'scatter', map, { layerId: 'id-3', asset, roomIds: ['x'] }),
    ).rejects.toThrow('None of the rooms x is on the floor');
    const empty = applyBuiltin(
      applyBuiltin(map, 'element.remove', { id: 'id-9' }),
      'element.remove',
      {
        id: 'id-8',
      },
    );
    await expect(runCommand(plugin, 'scatter', empty, { layerId: 'id-3', asset })).rejects.toThrow(
      'There are no rooms on this floor',
    );
    await expect(
      runCommand(plugin, 'scatter', map, {
        layerId: 'id-3',
        asset: { pack: 'p', path: 'objects/x.png' },
      }),
    ).rejects.toThrow();
  });

  it('its example runs on the example map', async () => {
    const command = plugin.commands?.[0];
    if (!command) throw new Error('no command');
    expect(traps(await runCommand(plugin, 'scatter', exampleMap(), command.example))).toHaveLength(
      2,
    );
  });
});
