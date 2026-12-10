/**
 * Export JSON: an example exporter plugin (ADR-0019). Writes what other tools usually need from a
 * battle map (rooms, walls, doors, lights, objects) in grid cells, as plain JSON.
 */
import {
  definePlugin,
  pluginExporter,
  z,
  type Element,
  type MapState,
  type Point,
} from '@lumencarta/plugin-api';

/** Version of the file format this plugin writes. */
export const FORMAT_VERSION = 1;

const round = (value: number): number => Math.round(value * 1000) / 1000;

function exportFloor(map: MapState, floor: MapState['floors'][number], visibleOnly: boolean) {
  const cells = (p: Point) => ({ x: round(p.x / map.cellSizePx), y: round(p.y / map.cellSizePx) });
  const elements: Element[] = floor.layers
    .filter((l) => l.visible || !visibleOnly)
    .flatMap((l) => l.elements);
  const of = (kind: string) => elements.filter((e) => e.kind === kind);
  const number = (e: Element, key: string) => Number(e[key]);
  return {
    id: floor.id,
    name: floor.name,
    rooms: of('room').map((e) => ({
      id: e.id,
      polygons: (e['polygons'] as { outer: Point[]; holes: Point[][] }[]).map((p) => ({
        outer: p.outer.map(cells),
        holes: p.holes.map((h) => h.map(cells)),
      })),
    })),
    walls: of('wall').map((e) => ({
      id: e.id,
      points: (e['points'] as Point[]).map(cells),
      closed: e['closed'] === true,
    })),
    portals: of('portal').map((e) => ({
      id: e.id,
      type: e['portal'],
      state: e['state'],
      /** The room or wall the portal sits in. */
      host: (e['host'] as { element: string }).element,
    })),
    lights: of('light').map((e) => ({
      id: e.id,
      ...cells({ x: number(e, 'x'), y: number(e, 'y') }),
      range: number(e, 'range'),
      intensity: number(e, 'intensity'),
      color: e['color'],
    })),
    objects: of('asset').map((e) => ({
      id: e.id,
      pack: e['pack'],
      path: e['path'],
      ...cells({ x: number(e, 'x'), y: number(e, 'y') }),
      rotation: number(e, 'rotation'),
      scale: number(e, 'scale'),
    })),
  };
}

export const plugin = definePlugin({
  exporters: [
    pluginExporter({
      name: 'map',
      title: 'Export map as JSON',
      description:
        'Writes the map as plain JSON for other tools: per floor its rooms (outlines), walls, doors and windows, lights and objects, all positions in grid cells. ' +
        'floorId exports one floor (default all); visibleOnly false includes hidden layers; pretty false writes one line.',
      fileExtension: 'json',
      params: z.object({
        floorId: z.string().optional().describe('Only this floor; default all floors'),
        visibleOnly: z.boolean().default(true).describe('Leave out hidden layers (default true)'),
        pretty: z.boolean().default(true).describe('Indented, readable JSON (default true)'),
      }),
      example: { pretty: true },
      run: (map, p) => {
        const floors = p.floorId ? map.floors.filter((f) => f.id === p.floorId) : map.floors;
        if (floors.length === 0) throw new Error(`No floor with ID "${String(p.floorId)}".`);
        const data = {
          format: 'lumencarta-json-export',
          version: FORMAT_VERSION,
          name: map.name,
          widthCells: map.widthCells,
          heightCells: map.heightCells,
          cellSizePx: map.cellSizePx,
          floors: floors.map((f) => exportFloor(map, f, p.visibleOnly)),
        };
        return JSON.stringify(data, null, p.pretty ? 2 : undefined);
      },
    }),
  ],
});
