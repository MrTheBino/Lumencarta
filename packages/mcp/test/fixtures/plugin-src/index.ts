// A test plugin, bundled by the plugin tests like a real plugin.
import {
  addElements,
  definePlugin,
  pluginCommand,
  pluginExporter,
  z,
} from '@lumencarta/plugin-api';

const LIGHT = {
  range: 4,
  intensity: 1,
  color: 'ffb060',
  texture: { builtin: 'light-soft' },
  rotation: 0,
  shadows: true,
  bake: true,
  export: true,
};

definePlugin({
  commands: [
    pluginCommand({
      name: 'add-lantern',
      title: 'Add lantern',
      description: 'Adds a warm light at x, y (map pixels) on a layer.',
      params: z.object({
        layerId: z.string().describe('Layer to put the light on'),
        x: z.number(),
        y: z.number(),
      }),
      example: { layerId: 'id-3', x: 640, y: 896 },
      run: (map, p, ctx) => {
        ctx.log(`lantern at ${String(p.x)}, ${String(p.y)}`);
        console.log('console output of the plugin');
        return addElements(map, p.layerId, [
          { id: ctx.newId(), kind: 'light', x: p.x, y: p.y, ...LIGHT },
        ]);
      },
    }),
    pluginCommand({
      name: 'lantern-from-file',
      title: 'Lantern from file',
      description: 'Reads "x,y" from a text file and adds a light there.',
      params: z.object({ layerId: z.string(), path: z.string() }),
      example: { layerId: 'id-3', path: 'lantern.txt' },
      run: async (map, p, ctx) => {
        const [x, y] = (await ctx.files.read(p.path)).split(',').map(Number);
        return addElements(map, p.layerId, [
          { id: ctx.newId(), kind: 'light', x: x ?? 0, y: y ?? 0, ...LIGHT },
        ]);
      },
    }),
  ],
  exporters: [
    pluginExporter({
      name: 'layer-list',
      title: 'Export layer list',
      description: 'Writes the names of all layers, one per line.',
      fileExtension: 'txt',
      params: z.object({}),
      example: {},
      run: (map) => map.floors.flatMap((f) => f.layers.map((l) => l.name)).join('\n'),
    }),
  ],
});
