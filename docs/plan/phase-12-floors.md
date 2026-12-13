# Phase 12 – Multiple floors: implementation plan

**Plan state:** approved (maintainer, 2026-12-10; Q-081 to Q-084: recommendations accepted).

## Goal

Buildings with cellar, ground floor and tower in one map file, edited floor by floor, exported to
Foundry V14 as one scene with levels, where tokens change floors by stairs.

## Done when (from the roadmap)

- [x] A tower with three floors and stairs stands in Foundry as one scene, and tokens change
      floors via the stairs. (P12-09, accepted by the maintainer, 2026-12-10)

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests (property tests where geometry is involved), an MCP
      tool with a description and an example; screenshot tests for what changes the view.
      (checked 2026-12-13: `floor-features.test.ts`, `tool-descriptions.test.ts`, `floors.spec.ts`)
- [x] The Foundry scene data Lumencarta writes matches what Foundry V14 itself writes for levels,
      walls, lights and Change Level regions (measured in P12-01, `docs/behavior/foundry-levels.md`).
      (compared 2026-12-13 with `foundry-scene.ts` and its tests; one difference: floor surfaces
      list every level, the demo's often leave out the lowest)

## What is known

- **The model has floors since phase 1:** `MapState.floors`, each with layers. Commands exist:
  `floor.add/remove/rename/move` and MCP `add_floor` and so on. The editor shows one floor at a
  time; the layer bar switches floors. Rendering, light and export (`floorId`) already work per
  floor.
- **dd2vtt has no floors;** each floor exports on its own (PNG, dd2vtt).
- **Foundry V14 has core Scene Levels** (release notes 14.353–14.370, community guides; not yet
  measured by us):
  - each level has an elevation range, its own background, foreground and fog images, and which
    other levels it sees;
  - walls, lights and other placeables belong to one, several or all levels;
  - regions with the **Change Level** behaviour move tokens between levels (stairs);
  - the default top elevation of a level is 4 × the grid distance (14.368).
  - Not confirmed: tokens are said to use a single `level` field instead of a set.
- The Universal Battlemap Importer (`dd-import` 6.1.2) assigns imported lights to a level
  (`_addLevelData`, foundry-lights.md); it imports one dd2vtt per scene.

Nothing about the exact JSON of V14 levels is known to us: it is measured first (P12-01), never
guessed (CLAUDE.md).

## Design

### A. Measuring Foundry V14 levels (P12-01, maintainer and agent)

The maintainer builds a small scene in Foundry V14:

- two levels, each with its own background image;
- a wall and a light on each level, and one wall shared by both;
- a Change Level region (stairs) between them;
- one token.

Then "Export Data" on the scene (JSON), plus the module list. The agent documents the structure
in `docs/behavior/foundry-levels.md`: levels, elevations, images, `levels` of walls and lights, the
token's level, and the region with its behaviour. All later Foundry output is checked against it.

### B. Model (P12-03)

- **Story height:** the map gets `storyHeightCells` (default 4, Foundry's default level height,
  Q-081). Floor _i_ spans _i_ × height to (_i_ + 1) × height in Foundry. Floors stay ordered bottom
  to top; a cellar is simply the lowest floor.
- **Connection element** (`kind: 'connection'`, on a layer of the lower floor):
  - `type` is `stairs`, `ladder` or `trapdoor`;
  - a rectangle in map pixels;
  - `toFloor`: the floor it leads to, the next floor up or down;
  - an optional texture (a pack asset), with a built-in look otherwise.
  - Commands `connection.add/update` (MCP `add_connection`, `update_connection`; removal through
    `delete_element`).
- **Opening element** (`kind: 'opening'`, an area on a floor):
  - the floor is cut away there, so the floor below shows through (galleries, holes, a stairwell);
  - commands `opening.add/subtract` (MCP `add_opening`, `cut_opening`);
  - property tests: unions without gaps, undo exact.
- File format 14 with a migration (old maps: story height 4, no connections or openings).

**Notes from the implementation (P12-03):**

- `storyHeightCells` is left out of the file while it is the default; `set_story_height` with
  `null` removes it again, so undo restores the map exactly.
- A connection may sit on either of its two floors; `toFloor` must be another floor than its own
  (checked by `add_connection` and `update_connection`). Removing the floor it leads to keeps the
  connection (undo of the removal brings everything back); the export (P12-06) skips a connection
  whose `toFloor` no longer exists and says so.
- The MCP name for `opening.subtract` is `close_opening` instead of the planned `cut_opening`,
  because "cut" reads like making an opening (Q-085).
- The example map (`createExampleMap`) now has stairs `id-16` on the ground floor and the
  stairwell opening `id-17` on the upper floor, so every command example applies to it.

**Notes from the implementation (P12-04):**

- An opening cuts its own layer and the layers below it on its floor; layers above it stay (a
  bridge or a railing over a hole). Openings on hidden layers cut nothing, like everything else
  on a hidden layer.
- The editor draws the next lower floor under a veil of the background colour: 70 % veil (the
  floor below at about 30 %) where the active floor is empty, no veil in openings. The switch is
  the "Floor below" button in the top bar next to "Grid" (there is no View menu yet), stored in
  the settings as `floorBelow` (default on).
- PNG and dd2vtt have no alpha, so a floor's image shows the background colour in its openings.
  `renderMapImage` leaves them transparent with `transparentOpenings: true`, for the scene
  package (P12-06).
- Connections without a texture: stairs are stone steps across the longer side that darken
  towards the far end, a ladder two rails with rungs, a trapdoor a plank square with a frame and
  a ring. A pack texture is stretched over the rectangle.

**Notes from the implementation (P12-05):**

- The floor bar is part of the layer bar, above the layers. With one floor it is a single row
  (name, "+▲", "+▼"), so the bar covers no more of the map than before; from two floors on it
  lists the floors top first (click: go there, double click: rename, drag: reorder) with
  "+ Above", "+ Below" and "Remove" (undo brings a removed floor back).
- No eye to hide a floor: only one floor is shown at a time, and "Floor below" (P12-04) switches
  the faint floor below off. Hiding a floor would need a new field in the model; not done.
- Page Up / Page Down go one floor up or down.
- Opening tool (key H): shapes like rooms; "Close" closes openings again. Stairs tool (key U):
  drag a rectangle; stairs, ladder or trapdoor as buttons; ▲ leads to the floor above, ▼ to the
  floor below (the other one if that does not exist; disabled on a map with one floor);
  "Look" chooses a pack object or none (Lumencarta's own look). The tool bar is 34 px wide, so
  there is no list of all floors; another floor than the next one is set with
  `update_connection`.

### C. Editor (P12-04, P12-05)

- **Floor bar** (above the layer bar): the floors top to bottom with the active one highlighted;
  add (above or below), rename by double click, reorder by dragging, an eye to hide one, remove
  (undo brings it back). Shortcuts: Page Up / Page Down to switch floors.
- **The floor below shows through** semi-transparently (about 30 %, switchable in the View menu and
  saved in Settings) so walls line up. This is for the editor only, never in exports.
- **Openings show the floor below** in the editor and in the floor's own image, which is
  transparent there.
- **Tools:** a connection tool (drag a rectangle, choose type and target floor in its panel) and an
  opening tool (shapes like rooms; "Cut" mode). Both go through the texture picker for a pack look.
- **Light is baked per floor**, as today. Light from a lower floor shining up through an opening is
  not baked (Q-083); Foundry lights it at play time.

### D. Export to Foundry (P12-06, P12-07)

- **Per floor:** PNG and dd2vtt as today, one floor each. dd2vtt has no floors, so connections
  and openings are not part of it (documented in `docs/behavior/`).
- **New: a Lumencarta scene package** (`.lcscene`, a stored zip like our other formats):
  - one image per floor (WebP, transparent in openings);
  - `scene.json` in the structure measured in P12-01: levels with elevations and images, walls,
    doors and lights per level, and a Change Level region per connection on both of its floors.
  - Built by a pure function in `packages/export` (`toFoundryScene`), tested against the measured
    structure.
- **The own Foundry module** (`foundry/lumencarta-importer/`, required from this phase on, Q-082):
  - adds "Import Lumencarta scene" to the Scenes sidebar;
  - reads the package, uploads the images to `Data/lumencarta/<scene>/` and creates the scene with
    its levels, walls, lights and regions in one step.
  - Written against the Foundry V14 API.
  - Tested with a fake Foundry API (vitest: which documents it creates); for real by the
    maintainer (P12-09).
  - Installing the module by hand from a release zip is enough for now; publishing it waits with
    the paused installers.

### E. MCP and skills (P12-08)

- **Keep the floor names** that exist (`add_floor`, `rename_floor`, …) instead of the roadmap's
  `add_level`; "level" is Foundry's word (Q-084).
- **New tools:** `add_connection`, `update_connection`, `add_opening`, `cut_opening`,
  `set_story_height`, and `export_foundry_scene` (writes the `.lcscene`). Previews and exports
  already take `floorId`.
- The skill `dungeon-design` gets a section on buildings with several floors.

**Notes from the implementation (P12-08, first part):** the floor tools are MCP tools through
their commands already (P12-03). The skill section "Buildings with several floors" is in
`skills/dungeon-design`; it names `export_foundry_scene` only once that tool exists (the skill
test fails on tools that do not exist).

**Notes from the implementation (P12-02, P12-06, P12-08):**

- P12-01 was measured from Foundry's official demo "Restored Keep" instead of a test scene
  (`docs/behavior/foundry-levels.md`); ADR-0020 follows it.
- `toFoundryScene` (`packages/export`) gives scene.json and the images to render; secret doors are
  cut out for Foundry (`door: 2`), windows become walls that block movement only. The app renders
  each floor (`transparentBackground` for the floors above: no background, straight alpha – the GPU
  gives premultiplied colours), writes it as WebP (with alpha above the lowest floor) to a temporary
  file and packs scene.json and the images with the pack writer (`pack_write`, which now also takes
  `.lcscene` and removes the temporary images). Export panel: "Foundry scene with levels
  (.lcscene)". MCP `export_foundry_scene` (format `lcscene` of the export request), live and
  headless; `pnpm live-check` exports a two-floor building through the real app and checks the
  package.

**Notes from the implementation (P12-07):**

- The module (`foundry/lumencarta-importer/`, a workspace member only for its tests) follows the
  V14 client source (14.371), not guesses: the button goes into `.header-actions` of the
  `renderSceneDirectory` hook (ApplicationV2: `(app, element)`); files go through
  `FilePicker.implementation` on the `data` source. `createDirectory` fails when the folder exists
  (local storage: Node's `EEXIST`), so the module asks `browse` whether `lumencarta/` exists
  instead of reading error texts; the scene folder is new for every import. `upload` returns
  `false`, nothing or `{}` on errors instead of throwing, so the module checks the returned
  `path`. The scene gets `foundry.utils.randomID()` as its ID (also the folder name) and is
  created with `keepId`; the IDs of levels, walls, lights and regions stay, as `keepEmbeddedIds`
  is true by default – the walls and regions refer to the level IDs.
- Order: folders, then all images, then the scene, so a failed upload leaves no scene behind.
- `scripts/import.mjs` and `scripts/zip.mjs` have no Foundry globals and are type-checked
  (`checkJs`); the tests build real packages with `toFoundryScene` and the pack writer and run
  them against a fake of the Foundry calls. The zip reader is fuzzed (corrupt input gives a
  `SceneFileError`, never a crash).
- `pnpm build:foundry` writes `dist/lumencarta-importer.zip` (only `module.json`, the scripts and
  the README) for installing by hand.

## Tasks

| ID     | Task                                                                         | Depends on  |
| ------ | ---------------------------------------------------------------------------- | ----------- |
| P12-01 | Measure Foundry V14 levels: maintainer exports a test scene; behaviour doc   | sample      |
| P12-02 | ADR-0020 floors, connections, openings, scene package and Foundry module     | P12-01      |
| P12-03 | Core: story height, connection and opening elements, commands, format 14     | P12-02      |
| P12-04 | Render: floor below see-through, openings, per-floor images                  | P12-03      |
| P12-05 | Desktop: floor bar, connection and opening tools                             | P12-04      |
| P12-06 | Export: `.lcscene` package with `toFoundryScene`                             | P12-01, -03 |
| P12-07 | Foundry module `lumencarta-importer` with tests on a fake API                | P12-06      |
| P12-08 | MCP tools and the skill section                                              | P12-03, -06 |
| P12-09 | Acceptance in Foundry V14: a tower with three floors and stairs (maintainer) | all         |

Order: P12-01 first (everything Foundry depends on it); P12-03 to P12-05 can start before its
answer, since the editor side needs no Foundry facts.

## Out of scope

- Roofs.
- Walls with a height inside a level (Foundry: one level = floor to ceiling).
- Baking light across floors.
- Importing Foundry scenes into Lumencarta.
- Publishing the Foundry module (paused with installers).
- Several buildings with different story heights in one map.
