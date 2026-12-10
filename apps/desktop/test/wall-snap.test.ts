import { applyInvocation, createBuiltinRegistry, createExampleMap } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { continueWall, snapToWalls } from '../src/editor/wall-snap';

const registry = createBuiltinRegistry();

/** The example map: room id-8 (512–1536 × 512–1280 px) and free wall id-10 (2560,512)→(2560,1280). */
const map = createExampleMap();
const stone = { builtin: 'wall-stone' };

describe('snapToWalls', () => {
  it('snaps to a free wall end first, else onto the nearest wall line, within the tolerance', () => {
    expect(snapToWalls(map, 'id-3', { x: 2570, y: 1275 }, 20)).toEqual({ x: 2560, y: 1280 });
    expect(snapToWalls(map, 'id-3', { x: 1000, y: 520 }, 20)).toEqual({ x: 1000, y: 512 });
    expect(snapToWalls(map, 'id-3', { x: 2550, y: 900 }, 20)).toEqual({ x: 2560, y: 900 });
    expect(snapToWalls(map, 'id-3', { x: 1000, y: 560 }, 20)).toBeNull();
    expect(snapToWalls(map, 'nope', { x: 1000, y: 512 }, 20)).toBeNull();
  });
});

describe('continueWall', () => {
  const draw = (points: [number, number][], wall = stone, closed = false) => ({
    type: 'wall.draw',
    params: {
      layerId: 'id-3',
      unit: 'px',
      points: points.map(([x, y]) => ({ x, y })),
      closed,
      wall,
    },
  });

  it('a wall drawn from a free wall end continues that wall', () => {
    expect(
      continueWall(
        map,
        draw([
          [2560, 1280],
          [3072, 1280],
        ]),
      ),
    ).toEqual({
      type: 'wall.extend',
      params: { id: 'id-10', at: 'end', points: [{ x: 3072, y: 1280 }], unit: 'px' },
    });
    expect(
      continueWall(
        map,
        draw([
          [3072, 256],
          [2560, 256],
          [2560, 512],
        ]),
      ),
    ).toEqual({
      type: 'wall.extend',
      params: {
        id: 'id-10',
        at: 'start',
        points: [
          { x: 2560, y: 256 },
          { x: 3072, y: 256 },
        ],
        unit: 'px',
      },
    });
  });

  it('leaves other walls alone: other texture, closed, not at an end, other commands', () => {
    const wood = draw(
      [
        [2560, 1280],
        [3072, 1280],
      ],
      { builtin: 'wall-wood' },
    );
    expect(continueWall(map, wood)).toBe(wood);
    const closed = draw(
      [
        [2560, 1280],
        [3072, 1280],
        [3072, 1500],
      ],
      stone,
      true,
    );
    expect(continueWall(map, closed)).toBe(closed);
    const apart = draw([
      [2600, 1300],
      [3072, 1280],
    ]);
    expect(continueWall(map, apart)).toBe(apart);
    const other = { type: 'room.add', params: {} };
    expect(continueWall(map, other)).toBe(other);
    const result = applyInvocation(
      registry,
      map,
      continueWall(
        map,
        draw([
          [2560, 1280],
          [3072, 1280],
        ]),
      ),
    );
    expect(result.ok).toBe(true);
  });
});
