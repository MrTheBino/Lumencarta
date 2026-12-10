import { describe, expect, it } from 'vitest';
import {
  addElements,
  allLayers,
  cellCentre,
  definePlugin,
  elementsOfKind,
  findLayer,
  pluginCommand,
  pluginExporter,
  rooms,
  seededRandom,
  withLayerElements,
  z,
} from '../src/index';
import { applyBuiltin, exampleMap, runCommand, runExporter, testContext } from '../src/testing';

describe('map helpers', () => {
  const map = exampleMap();

  it('list layers, find them and filter elements by kind', () => {
    expect(allLayers(map).map((l) => [l.floorId, l.layer.id])).toEqual(
      map.floors.flatMap((f) => f.layers.map((l) => [f.id, l.id])),
    );
    expect(findLayer(map, 'id-3')?.name).toBe(map.floors[0]?.layers[0]?.name);
    expect(findLayer(map, 'nope')).toBeUndefined();
    const all = allLayers(map).flatMap((l) => l.layer.elements);
    expect(elementsOfKind(map, 'room')).toEqual(all.filter((e) => e.kind === 'room'));
    expect(rooms(map)).toEqual(elementsOfKind(map, 'room'));
  });

  it('change elements without mutating the map', () => {
    const copy = structuredClone(map);
    const next = addElements(map, 'id-3', [{ id: 'x', kind: 'note' }]);
    expect(map).toEqual(copy);
    expect(findLayer(next, 'id-3')?.elements.at(-1)).toEqual({ id: 'x', kind: 'note' });
    expect(findLayer(withLayerElements(next, 'id-3', []), 'id-3')?.elements).toEqual([]);
    expect(() => addElements(map, 'nope', [])).toThrow('No layer with ID "nope".');
    expect(() => withLayerElements(map, 'nope', [])).toThrow('No layer with ID "nope".');
  });

  it('give cell centres in map pixels and repeatable random numbers', () => {
    expect(cellCentre(map, 2, 3)).toEqual({
      x: 2.5 * map.cellSizePx,
      y: 3.5 * map.cellSizePx,
    });
    const a = seededRandom(7);
    const b = seededRandom(7);
    const values = Array.from({ length: 100 }, () => a());
    expect(values).toEqual(Array.from({ length: 100 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(values).size).toBe(100);
    expect(seededRandom(8)()).not.toBe(values[0]);
  });
});

describe('testing helpers', () => {
  const plugin = definePlugin({
    commands: [
      pluginCommand({
        name: 'rename',
        title: 'Rename',
        description: 'Changes the map name (not allowed in API 1).',
        params: z.object({}),
        example: {},
        run: (map) => ({ ...map, name: 'Other' }),
      }),
      pluginCommand({
        name: 'clear',
        title: 'Clear',
        description: 'Removes all elements of a layer.',
        params: z.object({ layerId: z.string() }),
        example: { layerId: 'id-3' },
        run: (map, p) => withLayerElements(map, p.layerId, []),
      }),
    ],
    exporters: [
      pluginExporter({
        name: 'name',
        title: 'Name',
        description: 'The map name.',
        fileExtension: 'txt',
        params: z.object({}),
        example: {},
        run: (map) => map.name,
      }),
    ],
  });

  it('run commands like the host and refuse what the host refuses', async () => {
    const map = applyBuiltin(exampleMap(), 'map.setProperties', { name: 'Crypt' });
    expect(map.name).toBe('Crypt');
    expect(() => applyBuiltin(map, 'map.setProperties', { name: '' })).toThrow(
      /map.setProperties failed/,
    );
    const cleared = await runCommand(plugin, 'clear', map, { layerId: 'id-3' });
    expect(findLayer(cleared, 'id-3')?.elements).toEqual([]);
    await expect(runCommand(plugin, 'rename', map, {})).rejects.toThrow(
      /elements on existing layers only/,
    );
    await expect(runCommand(plugin, 'nope', map, {})).rejects.toThrow(
      'The plugin has no command "nope".',
    );
    await expect(runCommand(plugin, 'clear', map, {})).rejects.toThrow();
    expect(await runExporter(plugin, 'name', map, {})).toBe('Crypt');
    await expect(runExporter(plugin, 'nope', map, {})).rejects.toThrow('no exporter "nope"');
  });

  it('give a context without file access and with unique IDs', async () => {
    const ctx = testContext();
    expect([ctx.newId(), ctx.newId()]).toEqual(['test-1', 'test-2']);
    await expect(ctx.files.read('a')).rejects.toThrow('not granted');
    await expect(ctx.files.write('a', '')).rejects.toThrow('not granted');
    ctx.log('ignored');
  });
});
