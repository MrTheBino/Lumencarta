/**
 * Random traps: an example generator plugin (ADR-0019). It places a trap asset on free floor
 * cells inside rooms, away from walls and from each other. Repeatable with a seed.
 */
import {
  addElements,
  allLayers,
  cellCentre,
  definePlugin,
  findLayer,
  pluginCommand,
  pointInArea,
  rooms,
  seededRandom,
  z,
  type Element,
  type MapState,
  type RoomElement,
} from '@lumencarta/plugin-api';

const params = z.object({
  layerId: z.string().describe('Layer for the traps, e.g. the objects layer'),
  asset: z
    .object({
      pack: z.string().min(1),
      path: z.string().startsWith('textures/'),
    })
    .describe('The trap image: a pack asset found with search_assets (e.g. a pressure plate)'),
  count: z.number().int().min(1).max(50).default(3).describe('How many traps (1–50)'),
  minDistance: z
    .number()
    .min(0)
    .max(20)
    .default(2)
    .describe('Least distance between two traps in cells'),
  roomIds: z
    .array(z.string())
    .optional()
    .describe('Only in these rooms; default: every room on the floor of the layer'),
  scale: z.number().min(0.1).max(5).default(1).describe('Size of the trap image'),
  seed: z.number().int().optional().describe('The same seed gives the same traps'),
});

/** Cells whose centre and a margin around it lie on the floor of one of the rooms. */
export function floorCells(
  map: MapState,
  roomList: readonly RoomElement[],
): { x: number; y: number }[] {
  const margin = 0.4 * map.cellSizePx;
  const cells: { x: number; y: number }[] = [];
  for (let row = 0; row < map.heightCells; row++) {
    for (let column = 0; column < map.widthCells; column++) {
      const c = cellCentre(map, column, row);
      const probes = [
        c,
        { x: c.x - margin, y: c.y },
        { x: c.x + margin, y: c.y },
        { x: c.x, y: c.y - margin },
        { x: c.x, y: c.y + margin },
      ];
      if (roomList.some((room) => probes.every((p) => pointInArea(room.polygons, p))))
        cells.push(c);
    }
  }
  return cells;
}

/** The floor the layer is on, with all its layers. */
function floorOf(map: MapState, layerId: string) {
  const floorId = allLayers(map).find((l) => l.layer.id === layerId)?.floorId;
  return map.floors.find((f) => f.id === floorId);
}

export const plugin = definePlugin({
  commands: [
    pluginCommand({
      name: 'scatter',
      title: 'Scatter traps',
      description:
        'Places count traps (a pack asset) on free floor cells inside rooms of the floor of layerId: never in walls, not on cells that already hold an object, ' +
        'at least minDistance cells apart. roomIds limits it to some rooms. Use search_assets to find a trap image (e.g. "pressure plate", "spikes"). ' +
        'The same seed gives the same traps. Fails with the number of free cells if there are not enough.',
      params,
      example: {
        layerId: 'id-3',
        asset: { pack: 'example-pack', path: 'textures/objects/pressure_plate.png' },
        count: 2,
        seed: 7,
      },
      run: (map, p, context) => {
        if (!findLayer(map, p.layerId)) throw new Error(`No layer with ID "${p.layerId}".`);
        const floor = floorOf(map, p.layerId);
        const onFloor = rooms({ ...map, floors: floor ? [floor] : [] });
        const chosenRooms = p.roomIds ? onFloor.filter((r) => p.roomIds?.includes(r.id)) : onFloor;
        if (chosenRooms.length === 0) {
          throw new Error(
            p.roomIds
              ? `None of the rooms ${p.roomIds.join(', ')} is on the floor of layer "${p.layerId}".`
              : 'There are no rooms on this floor. Add rooms first (add_room or generate_rooms).',
          );
        }
        const occupied = new Set(
          (floor?.layers ?? [])
            .flatMap((l) => l.elements)
            .filter((e) => e.kind === 'asset')
            .map(
              (e) =>
                `${String(Math.floor(Number(e['x']) / map.cellSizePx))},${String(Math.floor(Number(e['y']) / map.cellSizePx))}`,
            ),
        );
        const free = floorCells(map, chosenRooms).filter(
          (c) =>
            !occupied.has(
              `${String(Math.floor(c.x / map.cellSizePx))},${String(Math.floor(c.y / map.cellSizePx))}`,
            ),
        );
        const random = seededRandom(p.seed ?? Math.floor(Math.random() * 2 ** 31));
        // Shuffle (Fisher–Yates), then take cells far enough from the traps taken so far.
        for (let i = free.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [free[i], free[j]] = [free[j] ?? { x: 0, y: 0 }, free[i] ?? { x: 0, y: 0 }];
        }
        const spacing = p.minDistance * map.cellSizePx;
        const taken: { x: number; y: number }[] = [];
        for (const cell of free) {
          if (taken.length === p.count) break;
          if (taken.every((t) => Math.hypot(t.x - cell.x, t.y - cell.y) >= spacing - 1e-6))
            taken.push(cell);
        }
        if (taken.length < p.count) {
          throw new Error(
            `Only ${String(taken.length)} trap(s) fit (${String(free.length)} free floor cells, ${String(p.minDistance)} cells apart). Lower count or minDistance, or use larger rooms.`,
          );
        }
        const traps: Element[] = taken.map((cell) => ({
          id: context.newId(),
          kind: 'asset',
          pack: p.asset.pack,
          path: p.asset.path,
          x: cell.x,
          y: cell.y,
          rotation: Math.floor(random() * 4) * 90,
          scale: p.scale,
          mirror: false,
          tint: null,
          shadow: 'none',
        }));
        context.log(`placed ${String(traps.length)} trap(s)`);
        return addElements(map, p.layerId, traps);
      },
    }),
  ],
});
