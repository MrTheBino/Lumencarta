/**
 * Template for a Lumencarta plugin (ADR-0019, skill "write-a-plugin"). Copy the folder, change
 * the id in plugin.json, and replace this command with your own.
 *
 * A command gets a copy of the map and returns the changed map. It may add, change and remove
 * elements on existing layers. Lumencarta checks the result and makes it one undo step.
 */
import { addElements, cellCentre, definePlugin, pluginCommand, z } from '@lumencarta/plugin-api';

export const plugin = definePlugin({
  commands: [
    pluginCommand({
      // Type "my-plugin.add-marker", MCP tool "my_plugin_add_marker".
      name: 'add-marker',
      title: 'Add marker light',
      description:
        'Adds a small coloured light in the middle of grid cell (column, row) on a layer, e.g. to mark a point of interest.',
      params: z.object({
        layerId: z.string().describe('Layer to put the light on'),
        column: z.number().int().min(0).describe('Grid column, 0 is the left edge'),
        row: z.number().int().min(0).describe('Grid row, 0 is the top edge'),
        color: z
          .string()
          .regex(/^[0-9a-f]{6}$/)
          .default('ff4040')
          .describe('Colour "rrggbb"'),
      }),
      example: { layerId: 'id-3', column: 3, row: 3 },
      run: (map, p, context) => {
        if (p.column >= map.widthCells || p.row >= map.heightCells)
          throw new Error(
            `Cell (${String(p.column)}, ${String(p.row)}) is outside the map (${String(map.widthCells)}×${String(map.heightCells)} cells).`,
          );
        const at = cellCentre(map, p.column, p.row);
        return addElements(map, p.layerId, [
          {
            id: context.newId(),
            kind: 'light',
            x: at.x,
            y: at.y,
            range: 1.5,
            intensity: 1,
            color: p.color,
            texture: { builtin: 'light-soft' },
            rotation: 0,
            shadows: true,
            bake: true,
            export: true,
          },
        ]);
      },
    }),
  ],
});
