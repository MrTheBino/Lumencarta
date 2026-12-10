import { exampleMap, runCommand } from '@lumencarta/plugin-api/testing';
import { describe, expect, it } from 'vitest';
import { plugin } from '../src/index';

describe('my-plugin add-marker', () => {
  it('adds a light in the middle of the cell', async () => {
    const result = await runCommand(plugin, 'add-marker', exampleMap(), {
      layerId: 'id-3',
      column: 3,
      row: 4,
    });
    const lights = result.floors[0]?.layers[0]?.elements.filter((e) => e.kind === 'light') ?? [];
    expect(lights).toContainEqual(
      expect.objectContaining({ x: 3.5 * 256, y: 4.5 * 256, color: 'ff4040', range: 1.5 }),
    );
  });

  it('explains what is wrong', async () => {
    await expect(
      runCommand(plugin, 'add-marker', exampleMap(), { layerId: 'id-3', column: 99, row: 0 }),
    ).rejects.toThrow('outside the map');
    await expect(
      runCommand(plugin, 'add-marker', exampleMap(), {
        layerId: 'id-3',
        column: 1,
        row: 1,
        color: 'red',
      }),
    ).rejects.toThrow();
  });

  it('its example runs on the example map', async () => {
    const example = plugin.commands?.[0]?.example ?? {};
    await expect(runCommand(plugin, 'add-marker', exampleMap(), example)).resolves.toBeDefined();
  });
});
