---
name: write-a-plugin
description: Write, test, build and install a Lumencarta plugin - a generator, an exporter or another command - with the plugin API (@lumencarta/plugin-api), so that it shows up in the editor's Plugins panel and as an MCP tool. Use when the user wants Lumencarta to do something it cannot do yet, such as a new generator, a file format for another tool, or a batch change.
---

# Writing a Lumencarta plugin

A plugin adds commands and exporters to Lumencarta. Each command becomes an MCP tool named
`<plugin_id>_<name>` and an entry in the editor's Plugins panel. Plugins run in a sandbox (a
worker with no file or network access) and talk to Lumencarta only through
`@lumencarta/plugin-api`. The rules are in `docs/adr/0019-plugins.md`.

## 1. Decide what it does

- **Command:** gets a copy of the map and returns the changed map. Lumencarta checks the result and
  makes it one undo step, labelled with the command's title. API 1 may only add, change and remove
  **elements on existing layers**. It may not change floors, layers or map settings; ask the user
  to create a layer first if one is needed.
- **Exporter:** gets the map and returns the text of a file. Lumencarta writes the file.
- Prefer one command with good parameters over many small ones. Make generators repeatable with a
  `seed` parameter (`seededRandom(seed)`).

## 2. Start from the template

1. Copy `plugins/template/` to `plugins/<id>/`. The id is 2–40 lower case letters, digits and
   dashes, e.g. `secret-doors`.
2. In `plugin.json` set `id`, `name`, `description`, `version`; in `package.json` set `name`.
   Then run `pnpm install`.
3. Write the plugin in `src/index.ts`; export the result of `definePlugin` as `plugin` for the tests.

```ts
import { addElements, definePlugin, pluginCommand, rooms, z } from '@lumencarta/plugin-api';

export const plugin = definePlugin({
  commands: [
    pluginCommand({
      name: 'add-marker', // tool <plugin_id>_add_marker
      title: 'Add marker light', // also the undo label
      description: 'What it does, what each parameter means, what errors say.',
      params: z.object({ layerId: z.string(), column: z.number().int().min(0) }),
      example: { layerId: 'id-3', column: 3 }, // must be valid on the example map
      run: (map, params, context) => addElements(map, params.layerId, [/* elements */]),
    }),
  ],
});
```

## 3. What the API offers

- Map model types (`MapState`, `Element`, `RoomElement`, `LightElement`, `AssetElement`, …). Positions
  are map pixels; one cell is `map.cellSizePx` pixels; `cellCentre(map, column, row)` gives the
  centre of a cell.
- Helpers that never mutate: `allLayers`, `findLayer`, `elementsOfKind`, `rooms`, `addElements`,
  `withLayerElements`.
- Geometry: `pointInArea`, `areaOf`, `unionAreas`, `intersectAreas`, `subtractArea`, `offsetArea`,
  `rectangle`. Room floors are in `room.polygons`.
- `seededRandom(seed)`, and in `context`: `newId()` for new element IDs, `log(message)`,
  `files.read` and `files.write`.
- Element fields are the same as in the map file: look at `get_map_state` output of a map that
  has the element, or at the MCP tool of the matching built-in command (e.g. `add_light`).
- Throw an `Error` with a clear message to fail; the map then stays as it was and the user or
  Claude sees the message.

## 4. Permissions

File access needs a permission. List it in `plugin.json` (`"permissions": ["files.read"]` or
`"files.write"`). The user must also allow it in the app (Plugins panel, asked once). Without both,
`context.files.read` throws with a message that says how to grant it. Network access is not part
of API 1. Ask for a permission only when the plugin really needs it, and say why in the
description.

## 5. Test

Write tests in `test/` with `@lumencarta/plugin-api/testing`:

- `exampleMap()` is the map from the examples; `applyBuiltin(map, 'room.add', {...})` builds more.
- `runCommand(plugin, name, map, params)` runs a command like the host: it parses the parameters
  and refuses results the host would refuse. `runExporter` does the same for exporters.
- Test the example, the main behaviour, every error message and, for generators, a property test
  with fast-check (see `plugins/random-traps/test/`).

`pnpm test` runs them, and `pnpm check` runs everything before a commit.

## 6. Build, install, use

1. `pnpm build:plugins <folder> --install` bundles `src/index.ts` into `dist/plugin.js` and copies
   it into the plugin folder (`LUMENCARTA_PLUGINS_DIR` or `~/.config/lumencarta/plugins`).
2. In the app: Plugins → Reload. The plugin shows up with a form for each command.
3. Restart the MCP server (it loads plugins at start). `list_plugins` then shows the plugin, its
   tools, its permissions and, if it could not be loaded, why.

Examples to read: `random_traps_scatter` (`plugins/random-traps`, a generator) and
`export_json_map` (`plugins/export-json`, an exporter).
