import {
  applyInvocation,
  createBuiltinRegistry,
  createMap,
  NEW_MAP_DEFAULTS,
  sequentialIdGenerator,
  type MapState,
} from '@lumencarta/core';

const registry = createBuiltinRegistry();

/** Fresh map: `id-1` map, `id-2` floor, `id-3` layer "Main". */
export function freshMap(widthCells = 12, heightCells = 8): MapState {
  return createMap({ ...NEW_MAP_DEFAULTS, widthCells, heightCells }, sequentialIdGenerator());
}

/** Applies commands in order; each must succeed. */
export function build(state: MapState, steps: readonly [string, unknown][]): MapState {
  let current = state;
  for (const [type, params] of steps) {
    const outcome = applyInvocation(registry, current, { type, params });
    if (!outcome.ok) throw new Error(`${type} failed: ${outcome.error.message}`);
    current = outcome.state;
  }
  return current;
}

/**
 * The export test map (phase 5 "Done when"): a rectangular room with a door, a window and a secret
 * door, a round room with a door on its curve, an angled free wall with a door and a closed free
 * wall without portals.
 */
export function exportTestMap(): MapState {
  return build(freshMap(16, 12), [
    [
      'room.add',
      {
        id: 'room-a',
        layerId: 'id-3',
        shape: { type: 'rectangle', x: 1, y: 1, width: 6, height: 4 },
      },
    ],
    ['door.place', { id: 'door-a', layerId: 'id-3', near: { x: 4.5, y: 1 } }],
    ['window.place', { id: 'window-a', layerId: 'id-3', near: { x: 7, y: 3 } }],
    [
      'door.place',
      { id: 'secret-a', layerId: 'id-3', near: { x: 1, y: 3 }, portal: 'secret-door' },
    ],
    [
      'room.add',
      { id: 'room-b', layerId: 'id-3', shape: { type: 'ellipse', cx: 11, cy: 4, rx: 2, ry: 2 } },
    ],
    ['door.place', { id: 'door-b', layerId: 'id-3', near: { x: 12.414, y: 5.414 } }],
    [
      'wall.draw',
      {
        id: 'wall-c',
        layerId: 'id-3',
        points: [
          { x: 2, y: 7 },
          { x: 5, y: 10 },
          { x: 9, y: 8 },
        ],
      },
    ],
    ['door.place', { id: 'door-c', layerId: 'id-3', near: { x: 7, y: 9 } }],
    ['portal.setState', { id: 'door-c', state: 'open' }],
    [
      'wall.draw',
      {
        id: 'wall-d',
        layerId: 'id-3',
        closed: true,
        points: [
          { x: 11, y: 8 },
          { x: 14, y: 8 },
          { x: 14, y: 10 },
        ],
      },
    ],
  ]);
}
