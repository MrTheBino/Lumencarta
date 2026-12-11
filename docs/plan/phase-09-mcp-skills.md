# Phase 9 – Complete MCP and skills: implementation plan

**Plan state:** approved (maintainer, 2026-12-09; Q-062 to Q-065: recommendations accepted) · **Phase done:** 2026-12-10 (every "Done when" item checked)
**Roadmap:** [ROADMAP.md – Phase 9](ROADMAP.md#phase-9--complete-mcp-and-skills)
**Started before phase 8's acceptance:** Q-061 (P8-09 is checked later; faults found there come
first).

## Goal

Claude builds a finished, lit map from a description and checks it itself.

## Done when (from the roadmap)

- [x] From "crypt with 5 rooms, a trap and a water basin" Claude creates a map, checks it via
      preview and exports it as dd2vtt. (Accepted by the maintainer in Lumencarta and in Foundry
      through dd2vtt, 2026-12-10.)
- [x] A Lumencarta-format pack with at least 10,000 assets loads, is searchable in the asset
      browser and its assets can be placed. (e2e `large-pack.spec.ts`)

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests (property tests for the generators) and an MCP tool
      with a description and an example; screenshot tests for what changes the view.
      (`tool-descriptions.test.ts` incl. the example plugins; references generate-cave,
      generate-rooms, style-cave, plugins-panel)
- [x] `render_preview` without the app gives the same image as the app (compared per pixel).
      (`pnpm live-check`: "same map with and without the editor: identical")
- [x] A plugin command becomes an MCP tool; a plugin without the file permission cannot read files.
      (`packages/mcp/test/plugins.test.ts`, e2e `plugins.spec.ts`, `pnpm live-check`)

## What is known

- Every public command already is an MCP tool, generated from its schema, with an example that
  runs on the example map (framework test). Session tools: map files, undo/redo, import, export,
  `bake_preview` (live mode only).
- Rendering needs WebGL (PixiJS); the MCP server is a Node process without one (ADR-0004,
  ADR-0013). The app renders previews and exports today.
- `assets.scatter` exists (phase 7). The extension registry registers commands, element kinds,
  and is the base for plugins (phase 1). `packages/plugin-api` is an empty package.
- DungeonDraft packs are read through the catalog with caches (ADR-0010); packs are read-only and
  never converted (CLAUDE.md).
- `skills/` is empty; there is no setup guide for Claude Desktop or Claude Code.

## Design

### A. MCP, previews, generators, presets, skills

1. **`render_preview` without the app (ADR-0017):** the MCP server starts the installed app in a
   hidden render mode (no window shown, no editor) when no app is running, sends it the map and
   gets the image back over the existing bridge; it stops after a minute without requests (Q-062).
   Regions: `x, y, width, height` in cells and `maxSize`. `bake_preview` becomes an alias of it.
   Export (`export_png`, `export_dd2vtt`) uses the same path, so it works headless too.
2. **Generators as commands** (each one undo step, seeded, so preview and result are equal):
   - `generate.cave` (`generate_cave`): cellular automaton on a cell grid in a region (fill,
     steps, seed) → the cave as a room area with a cave wall texture, smoothed outline;
   - `generate.rooms` (`generate_rooms`): room complex in a region (room count, room sizes,
     corridor width, seed): rooms and corridors as merged rooms, doors where corridors meet rooms;
   - scattering exists (`assets.scatter`); presets give it asset groups.
3. **Style presets** (`list_styles`, `apply_style`): crypt, tavern, cave, castle. A preset names
   wall, floor, terrain and path textures, door and window textures, asset groups (search terms
   and tags, not fixed packs) and light values (ambient, light colour, range). Built-in textures
   always work; pack textures are used when the pack is loaded (Q-063).
4. **Skills** (`skills/`): "dungeon design" (grid sizes, room sizes, a focal point per room, light
   moods, check with `render_preview`), "adventure to map" (room list → rooms, connections,
   contents, lights), each with a worked example using the real tool names.
5. **Setup guide** (`docs/setup-claude.md`): Claude Code (`.mcp.json`) and Claude Desktop
   (config file per system), checking the connection, live and headless mode.

### B. Lumencarta asset pack format (ADR-0018, Q-064)

- A pack is a folder (or a single uncompressed `.lcpack` archive of that folder): `pack.json`
  (ID, name, version, author, licence, format version), `index.bin` (all assets: path, kind,
  tags, size in pixels, footprint in cells, thumbnail slot; sorted, binary-searchable),
  thumbnail atlases (`thumbs/NNN.webp`, 64 px), the images. Built for 100,000 assets: the index
  loads in one read, thumbnails stream per atlas, images load on use.
- The catalog gets a second reader; search, browser and placing treat both formats alike.
  Assets of Lumencarta packs are referenced like DungeonDraft assets (pack ID and path).
- A CLI `lumencarta-pack build <folder>` makes a pack from a folder of images (own or freely
  licensed assets). DungeonDraft packs are never converted.
- Test: a generated pack of 10,000 small CC0 images (made at test time, not stored) loads, is
  searched in the browser and placed; load time and memory measured.

### C. Plugins (ADR-0019, Q-065)

- `packages/plugin-api`: versioned (semver, `apiVersion` in `plugin.json`), defines what a plugin
  may register: commands (schema, apply on a map copy, MCP description and example), generators,
  importers, exporters. Plugins see the map model and the geometry helpers through this API only.
- Sandbox: each plugin runs in a Web Worker in the app and in a `worker_thread` in the headless MCP
  server; it gets the map, returns the new map; the host turns the result into one undoable patch
  and checks it like any command (schema, invariants). File and network access only through API
  calls the host grants per permission (`plugin.json`), asked once and stored.
- Plugin commands register in the extension registry, so they appear as MCP tools automatically.
- Two example plugins (`plugins/random-traps`: a generator command; `plugins/export-json`: an
  exporter), a template (`plugins/template`) with a test, a skill "write a plugin".

## Tasks

| ID    | Task                                                                                 | Depends on |
| ----- | ------------------------------------------------------------------------------------ | ---------- |
| P9-01 | ADR-0017 headless rendering; hidden render mode of the app; `render_preview` regions | Q-062      |
| P9-02 | Export and preview without the app through the render mode; MCP tests                | P9-01      |
| P9-03 | `generate_cave` with property tests and screenshot                                   | –          |
| P9-04 | `generate_rooms` (rooms, corridors, doors) with property tests and screenshot        | –          |
| P9-05 | Style presets and `apply_style`; scatter groups                                      | Q-063      |
| P9-06 | MCP review: descriptions and examples of all tools; tool list test                   | –          |
| P9-07 | Skills "dungeon design", "adventure to map"; setup guide                             | P9-01..06  |
| P9-08 | Acceptance run: the crypt from the description, by an agent through MCP only         | P9-07      |
| P9-09 | ADR-0018 pack format; reader in the catalog; `lumencarta-pack build`                 | Q-064      |
| P9-10 | 10,000-asset test pack: load, search, place; measured                                | P9-09      |
| P9-11 | ADR-0019 plugin API, sandbox and permissions                                         | Q-065      |
| P9-12 | Plugin host in the app and in the MCP server; plugin commands as MCP tools           | P9-11      |
| P9-13 | Example plugins, template, skill "write a plugin"                                    | P9-12      |

Order: block A first (it gives Claude the tools to build maps), then B, then C.

## Open questions for this phase

- **Q-062:** how `render_preview` renders without the app – resolved: hidden render mode of the app.
- **Q-063:** style presets with pack assets – resolved: built-ins plus objects found by tags.
- **Q-064:** the pack format's container – resolved: folder or uncompressed `.lcpack`.
- **Q-065:** where plugin code runs – resolved: worker, map copy in, new map out, one patch.

## Out of scope

Plugin manager (install, enable, update: phase 11), UI panels and render effects from plugins
(later; the API leaves room for them), towns and canals generators, publishing packs.

## Implementation notes

- **P9-01/P9-02 (2026-12-09):** ADR-0017. Hidden render mode of the app (window created hidden,
  shown only outside render mode; bridge opened by `render_service_ready` after the packs; exit
  when the MCP server's connection ends), `RenderService` in the MCP server (start on demand,
  private discovery folder, stop after 60 s idle, on exit and on signals). `render_preview` with
  `region` (cells), `bake_preview` kept as its alias; exports without the editor. Tests: unit
  tests with a fake app (`render-service.test.ts`), e2e region preview (`lights.spec.ts`),
  `pnpm live-check` without the editor (preview 1.5 s first, 40 ms later; export; the same map
  exported with and without the editor gives identical pixels), and a hard kill of the MCP server
  leaves no app behind (checked by hand).
- **P9-03 (2026-12-09):** `generate.cave` (`generate_cave`, `packages/core/src/commands/builtin/generators.ts`):
  cellular automaton on `resolution` grid squares per cell in a region (usual cave rule: rock
  stays with ≥ 4 rock neighbours, open ground turns to rock with ≥ 5; edge always rock), only the
  largest 4-connected open area kept, outline merged, rounded (two rounds of Chaikin), simplified
  and normalised; added with `addRoomArea` (extracted from `room.add`, so caves merge with rooms
  they touch). Seeded (default seed 1). Tests: execute/undo, determinism, merging, errors,
  connectivity of the grid, property test (150 runs: one piece, no self-intersection, inside the
  region, or the "solid rock" error); screenshot `generate-cave.png` (approved, Q-066).
- **P9-04 (2026-12-09):** `generate.rooms` (`generate_rooms`): rooms placed at random at least
  one cell apart, joined along a minimum spanning tree of their centres plus a loop per four
  rooms by L-shaped corridors; rooms and corridors become one room (`addRoomArea`); a door sits in
  a short free wall across each corridor mouth that meets a room side square on (`wall.draw` and
  `door.place` applied in turn, returned as one layer patch = one undo step). Tests: execute/undo,
  determinism, `doors: false`, errors, property test (100 runs: rooms apart and inside, one
  connected room, every door on a room side); screenshot `generate-rooms.png` (approved, Q-067).
- **P9-05 (2026-12-09):** style presets (`STYLE_PRESETS`: crypt, tavern, cave, castle; built-in
  textures, ambient, light colour and range, object search terms; Q-063). `style.apply`
  (`apply_style`): one undo step for a layer's rooms, free walls, doors, windows and lights plus
  the ambient light (inverse `style.restore`, internal: layer patches and lighting).
  `list_styles` (MCP, catalog): the presets with objects found in the loaded packs per term, or a
  note without packs. New built-in texture `floor-cave`. Tests: execute/undo, options, preset
  validity; MCP list_styles with the mini pack and without packs; screenshot `style-cave.png`
  (approved, Q-068). The editor UI for presets is left out (MCP feature in this phase).
- **P9-06 (2026-12-09):** review of all 60 MCP tools: every one has a title, a description and an
  example (only `get_map_state` lacked one). `tool-descriptions.test.ts` keeps it so: each
  example must parse with the tool's own input schema; names unique and snake_case. Units are
  stated per tool (cells for shapes and generators, map pixels for objects and lights).
- **P9-07 (2026-12-09):** `docs/setup-claude.md` (Claude Code, Claude Desktop, live and headless
  mode, problems), skills `skills/dungeon-design` and `skills/adventure-to-map` (worked example:
  the crypt of the acceptance). `tool-descriptions.test.ts` checks that the skills and the guide
  name only existing tools and that each skill has front matter.
- **P9-08 (2026-12-09):** acceptance run by Claude (the agent of this session) through MCP only
  (live mode against the real app; each call a separate MCP client), following the skill
  `dungeon-design`: `create_map` 28 × 20 → `generate_rooms` (5 rooms, seed 3) → `render_preview`
  → `apply_style` "crypt" → `list_styles` / `search_assets` (sarcophagus, urns, skulls, candles,
  a pit trap from the maintainer's packs) → `add_layer` "Objects", `add_water` (the basin),
  `place_asset`, `add_light` → `render_preview` (whole map and a region) → fixes → `save_map`,
  `export_dd2vtt` (140 px per cell: 3920 × 2800 px, 9 doors, 5 lights, ambient `3a3a48`). The
  previews caught three faults, all fixed through MCP: a light placed outside the entrance room,
  objects missing after a failed call, and red mask objects (Colorable) without tint. Files for
  the maintainer in `tmp/lumencarta_abnahme_phase9/` (outside the repository): `crypt.lumencarta`,
  `crypt.dd2vtt`, `crypt-preview.png`. The skill now covers masks, open corridor mouths and lights
  outside rooms.
- **Flaky (2026-12-09):** once, under the full parallel load of `pnpm check`, `generators.spec.ts`
  "apply_style cave" exceeded Playwright's 30 s test timeout (alone it takes 6 s; the two
  following full runs passed). Not changed; if it happens again, raise a question about the test
  timeout (like Q-050) instead of loosening it silently.
- **P9-09 / P9-10 (2026-12-09):** ADR-0018, `docs/pack-format.md`. Deviation from the design
  above, explained in the ADR: the zip directory is the index (no `index.bin`) and the app keeps
  making and caching thumbnails (no atlases): 10,000 assets load and are catalogued in about 30 ms.
  `loadPack` reads both formats (`packages/ddpack/src/lcpack/zip.ts`); the app (Rust) and the MCP
  server list `.lcpack` files; `pnpm lumencarta-pack build` (streaming, zip64, fixed date; `unzip
-t` passes). Tests: round trip (property), zip64 directory of a 5 GiB pack, refusals with clear
  messages, both formats in one catalog, 10,000 assets (load 32 ms, search 1.5 ms), the folder
  builder, fuzzing (4,000 runs); e2e `large-pack.spec.ts`: the editor with a generated
  10,000-asset pack (ready after about 1 s), search in the browser, drag an asset onto the map.
- **P9-11 (2026-12-10):** ADR-0019. Core: registry slots `pluginCommands`/`pluginExporters`,
  `pluginResultPatch` (result → `layers.patchMany`, removals before insertions so elements can
  move between layers; property test), `EditorSession.runPluginCommand`/`runPluginExport`, session
  op `pluginExport`. `@lumencarta/plugin-api` 1.0.0: `definePlugin`, map helpers, worker runtime,
  `/host` (connection with timeout, restart, permission checks; manifest), `/testing`. While
  running `pnpm check` the cave property test found a real bug in P9-03 (a speck inside a pinched
  hole); fixed with its own regression test (separate commit).
- **P9-12 (2026-12-10):** MCP server: `packages/mcp/src/plugins.ts` loads the plugin folder at
  start into a worker_thread each (`--permission`, empty env, output to stderr); plugin commands and
  exporters become tools, plus `list_plugins`. Measured in `plugins.test.ts`: code that bypasses the
  API gets `ERR_ACCESS_DENIED` for files, child processes, workers and sockets, no `fetch`, an empty
  environment. App: Rust `plugins.rs` (list folders, `plugins.json` decisions, text files), CSP
  `worker-src 'self' blob:`, `PluginManager` with Web Workers, Plugins panel (forms built from the
  JSON Schema, a layer select for `layerId`, Allow/Deny per permission). e2e `plugins.spec.ts`:
  run from the panel as one undo step, permission asked and kept, the worker has no `fetch`, XHR,
  WebSocket, `importScripts`, DOM or Tauri IPC, broken plugins listed. `pnpm live-check` runs a
  plugin in the real app (under its CSP) over MCP, writes an export and checks the refusal. The
  screenshot test of the Plugins panel is in `example-plugins.spec.ts` (Q-069).
- **P9-13 (2026-12-10):** `plugins/random-traps` (command `random_traps_scatter`: traps on free
  floor cells inside rooms, 0.4 cell from walls, off cells with objects, `minDistance` apart,
  seeded; property test), `plugins/export-json` (exporter `export_json_map`: rooms, walls, portals,
  lights, objects in cells), `plugins/template` (`my_plugin_add_marker`, with tests and a
  README), `pnpm build:plugins [folder…] [--install]` (esbuild IIFE, about 450 KB each: zod and
  Clipper), vitest project `plugins`, skill `write-a-plugin`, setup guide section. The MCP tool
  test loads the bundled examples, so their descriptions and examples are checked and skills may
  name their tools. e2e `example-plugins.spec.ts`: traps scattered from the panel land in the
  room. Reference image of the panel `plugins-panel.png` approved (Q-069).
- **P9-08 review (2026-12-10):** the maintainer found a room of the crypt open beside a door: a
  corridor ran along the room's side for 2 cells, the door wall covered 1. Fix in `generate_rooms`:
  openings are found on the cell grid (every edge between a room cell and a corridor cell outside
  all rooms, joined into runs along a side) and each run gets a door wall; this also closes
  corridors passing through a third room (a second open spot in the crypt). Regression test with
  the crypt's parameters plus a property check that every opening is closed;
  `generate-rooms.png` is unchanged. The crypt was fixed through MCP (`delete_element`,
  `draw_wall`, `place_door`) and exported again; the old files are in `alt-v1/`.

## After the phase: found while building maps over MCP (2026-12-11)

### Q-135 · `search_assets` matches at the start of words

- `Catalog` (`packages/ddpack/src/catalog/catalog.ts`) keeps the words of each name and path
  (`searchWords`: split at `_`, `/`, `-`, `.`, spaces and camel case). A query word matches when
  it starts such a word: "table" finds "Table" and "Tables", not "Vegetables".
- Ranking: first the results where more query words are whole words, then where the first
  query word is found (a whole word of the name, the start of a word of the name, the path).
- The asset browser in the editor uses the same search. The `search_assets` description says
  how words match.
- Test (`test/catalog.test.ts`): the failing query `"Tables table wood walnut"` next to vegetable
  baskets and crates finds the table alone; "wood" ranks whole words before "WoodenTable". The
  old test's `"b"` matched inside "table" and "objects"; now only "Barrel".

### Q-134 · Command tools refuse unknown asset references

- `createServer` wraps every command tool: before the command runs, `assetReferences` collects
  each `{pack, path}` in the arguments at any depth (texture, `place_asset`, `scatter_assets`'
  list, posts, …) and `CatalogService.checkReferences` looks them up in the loaded catalog.
- An unknown pack or path refuses the call with code `unknown_asset`: the pack folder and the
  loaded packs, or the closest paths of that pack (same file name first, then shared words; the
  words every path has, like "textures" and "png", do not count). Nothing is changed.
- Only the references a tool is given are checked, so a map with packs that are not installed
  stays editable. Without a pack folder nothing is checked. Built-in textures are not asset
  references.
- The check uses the MCP server's catalog (the pack folder from the settings). A pack that is
  only on the map from the pack editor ("try on the map") is not in it and is refused.
- Tests (`packages/mcp/test/catalog.test.ts`): `paint_floor` with a path one folder short is
  refused with the right closest path and the map is unchanged; an unknown pack in `place_asset`
  and a wrong path inside `scatter_assets`' list are refused; without a pack folder the call
  goes through.
