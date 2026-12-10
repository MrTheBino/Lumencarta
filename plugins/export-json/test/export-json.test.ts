import { applyBuiltin, exampleMap, runExporter } from '@lumencarta/plugin-api/testing';
import { describe, expect, it } from 'vitest';
import { plugin } from '../src/index';

describe('export-json', () => {
  it('writes rooms, walls, portals, lights and objects in cells', async () => {
    let map = applyBuiltin(exampleMap(), 'light.add', {
      layerId: 'id-3',
      id: 'l1',
      x: 640,
      y: 896,
    });
    map = applyBuiltin(map, 'asset.place', {
      layerId: 'id-3',
      id: 'crate',
      pack: 'example-pack',
      path: 'textures/objects/crate.png',
      x: 768,
      y: 768,
    });
    const data = JSON.parse(await runExporter(plugin, 'map', map, {})) as {
      floors: {
        rooms: unknown[];
        walls: unknown[];
        portals: unknown[];
        lights: unknown[];
        objects: unknown[];
      }[];
    } & Record<string, unknown>;
    expect(data).toMatchObject({
      format: 'lumencarta-json-export',
      version: 1,
      name: map.name,
      widthCells: map.widthCells,
      cellSizePx: 256,
    });
    const floor = data.floors[0];
    expect(floor?.rooms).toEqual([
      {
        id: 'id-8',
        polygons: [
          {
            outer: [
              { x: 2, y: 2 },
              { x: 6, y: 2 },
              { x: 6, y: 5 },
              { x: 2, y: 5 },
            ],
            holes: [],
          },
        ],
      },
    ]);
    expect(floor?.walls).toEqual([
      {
        id: 'id-10',
        points: [
          { x: 10, y: 2 },
          { x: 10, y: 5 },
        ],
        closed: false,
      },
    ]);
    expect(floor?.portals).toEqual([{ id: 'id-9', type: 'door', state: 'closed', host: 'id-8' }]);
    expect(floor?.lights).toContainEqual({
      id: 'l1',
      x: 2.5,
      y: 3.5,
      range: 5,
      intensity: 1,
      color: 'ffe6b4',
    });
    expect(floor?.objects).toContainEqual({
      id: 'crate',
      pack: 'example-pack',
      path: 'textures/objects/crate.png',
      x: 3,
      y: 3,
      rotation: 0,
      scale: 1,
    });
  });

  it('exports one floor, leaves out hidden layers unless asked, and writes one line on request', async () => {
    let map = applyBuiltin(exampleMap(), 'floor.add', {
      id: 'upper',
      layerId: 'upper-main',
      name: 'Upper',
    });
    map = applyBuiltin(map, 'layer.setVisible', { id: 'id-3', visible: false });
    const one = JSON.parse(await runExporter(plugin, 'map', map, { floorId: 'upper' })) as {
      floors: { name: string }[];
    };
    expect(one.floors.map((f) => f.name)).toEqual(['Upper']);
    const hidden = JSON.parse(await runExporter(plugin, 'map', map, {})) as {
      floors: { rooms: unknown[] }[];
    };
    expect(hidden.floors[0]?.rooms).toEqual([]);
    const all = JSON.parse(await runExporter(plugin, 'map', map, { visibleOnly: false })) as {
      floors: { rooms: unknown[] }[];
    };
    expect(all.floors[0]?.rooms).toHaveLength(1);
    expect(await runExporter(plugin, 'map', map, { pretty: false })).not.toContain('\n');
    await expect(runExporter(plugin, 'map', map, { floorId: 'nope' })).rejects.toThrow(
      'No floor with ID "nope".',
    );
  });
});
