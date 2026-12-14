# Lumencarta – Roadmap (phase plan)

> **This file is the source of truth for scope and order.** It is the English version of the
> maintainer's original phase plan (German, kept outside the repo). If the two ever disagree,
> this file wins once the maintainer has merged it; open a question in
> [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) instead of silently picking one.
>
> Changing scope, order or a "Done when" item requires the maintainer's approval.

## Goal and principles

Lumencarta is a desktop editor for battle maps on Windows, Linux and macOS. It uses DungeonDraft
asset packs directly, bakes lighting into the map image and exports to Foundry through Universal
VTT (`.dd2vtt`). Claude can drive every feature through MCP.

Twelve phases (0–11) lead there. The last one adds multiple floors after version 1.0. After
phase 5 the first map with walls and doors already reaches Foundry.

### Tech stack

| Area               | Choice                                    |
| ------------------ | ----------------------------------------- |
| App shell          | Tauri 2 (Windows, Linux, macOS)           |
| Language           | TypeScript, strict                        |
| Rendering          | PixiJS v8 (WebGL2)                        |
| Geometry           | Clipper2 (JS port) for polygon operations |
| UI                 | Svelte 5                                  |
| Tests              | Vitest (logic), Playwright (screenshots)  |
| MCP                | official TypeScript SDK                   |
| Package management | pnpm monorepo                             |

### Architecture principles (apply to every phase)

1. The map is a pure data model. Rendering only reads it.
2. Every change is a command. UI, undo/redo, CLI and MCP use the same commands.
3. The core (model, commands, geometry, import, export) runs in Node without a window, so it can
   be tested and used by the MCP server.
4. The save format is versioned JSON. Assets are referenced by pack ID and path, never copied.
5. Every phase ends with tests and at least one screenshot test, so Claude Code can verify the
   result itself.
6. Tools, generators, importers and exporters register through a registry, built-ins included.
   Plugins use the same path.

## Overview

The phases run one after another. Each stage ends with a milestone that is checked in Foundry or
against a real pack.

| Stage                              | Phases  | Milestone                                                                |
| ---------------------------------- | ------- | ------------------------------------------------------------------------ |
| Foundation                         | 0 – 2   | Real DungeonDraft packs load and an asset can be placed on a map         |
| Buildings and first Foundry export | 3 – 5   | A map with round and angled walls and doors stands in Foundry            |
| Look and light                     | 6 – 8   | A lit tavern looks the same in Foundry as in the editor                  |
| Claude integration and UI          | 9 – 10  | Claude builds a map from a description; the editor is comfortable to use |
| Release and floors                 | 11 – 12 | Installers ship; multi-floor scenes                                      |
| Mood                               | 13      | A map with the mood of a graded commercial battle map                    |
| Packs                              | 14      | Artists make, share and sell their own Lumencarta packs                  |

## Project structure and MCP connection

The project is a monorepo with separate packages. Only `render` and `desktop` need a window;
everything else also runs in Node.

| Package               | Contents                                                           |
| --------------------- | ------------------------------------------------------------------ |
| `packages/core`       | Data model, commands, undo/redo, save and load, extension registry |
| `packages/geometry`   | Polygons, curves, walls, Clipper2 binding, visibility polygons     |
| `packages/ddpack`     | Reader for `.dungeondraft_pack` (Godot PCK), asset catalog         |
| `packages/render`     | PixiJS rendering, shaders for terrain, shadows, light              |
| `packages/export`     | PNG export (tiled), dd2vtt export                                  |
| `packages/mcp`        | MCP server (tools, resources)                                      |
| `packages/plugin-api` | Public, versioned plugin API, worker sandbox, permissions          |
| `apps/desktop`        | Tauri app with UI                                                  |
| `plugins/`            | Example plugins and plugin template                                |
| `skills/`             | SKILL.md files for Claude                                          |

### How MCP connects to the app

- The MCP server is a small Node program. Claude Desktop or Claude Code starts it over stdio.
- When the app is running, the server connects to it over a local WebSocket. Claude then works
  live on the open map and the user sees every change immediately.
- When the app is not running, the server works directly with the core on the map file. Image
  previews in this mode only exist once a windowless render path exists (see Risks).
- The WebSocket listens on localhost only and requires a token that the app generates at start.

## Plugin system

The editor gets its own plugin system. The extension registry is built in phase 1, the public
plugin API in phase 9, the plugin manager in phase 11. DungeonDraft mods are not supported.

What a plugin can contribute:

- Commands, for example "place random trap"
- Tools and brushes
- Generators for caves, towns, canals or room complexes
- Importers and exporters for other formats and tabletops
- Render effects such as fog or colour grading
- UI panels

How it is built:

- A plugin is a TypeScript module with a `plugin.json`: ID, version, supported API version,
  required permissions.
- Plugins talk to the editor only through the versioned plugin API (`packages/plugin-api`), never
  through internals or the DOM.
- Plugins run sandboxed in a Web Worker. File and network access only with the user's permission.
- Built-in features use the same interface, so the API stays complete and tested.
- Every plugin command automatically becomes an MCP tool, so Claude can use installed plugins
  immediately.
- A skill "write a plugin" lets Claude build new plugins from the template, including tests.

---

## Phases 0–2: Foundation

### Phase 0 – Project scaffold

**Goal:** An empty window starts on all three systems and the toolchain works.

- pnpm monorepo with the packages from the project structure, TypeScript strict, ESLint, Prettier
- Tauri 2 app with a PixiJS surface that draws a grid
- Vitest and Playwright set up, first screenshot test
- GitHub Actions: tests and builds for Windows, Linux and macOS
- CLAUDE.md with the architecture principles; quality tools as described in
  [Code quality and verification](#code-quality-and-verification)
- Public GitHub repository with LICENSE (MIT), README, CONTRIBUTING.md and code of conduct;
  project name Lumencarta (check first: trademark register (TMview), GitHub name, domain)
- Early Linux performance test (see [Risks](#risks-and-decisions))

**Done when:**

- [x] The app starts on all three systems and shows a grid. _(Linux-first: Windows and macOS
      deferred until the release at the latest, decision Q-010.)_
- [x] `pnpm test` passes, including the screenshot test.

### Phase 1 – Core: data model, commands, camera

**Goal:** A map can be created, saved, loaded and edited with undo/redo.

- Data model: map (size, grid size in pixels per cell), floors and layers, elements with stable
  IDs. Floors are in the model from the start; the UI for them follows in phase 12.
- Command system with undo/redo and grouping (one brush stroke = one command); one history per
  map shared by UI, MCP and plugins; history in memory only, bounded by step count and memory
  budget (see [ADR-0006](../adr/0006-undo-redo-model.md))
- Camera: zoom, pan, grid on/off, snap to grid
- Save and load as versioned JSON with migrations
- First MCP scaffold with `create_map`, `get_map_state`, `undo` and `redo`
- Extension registry: commands, tools, generators, importers and exporters register there

**Done when:**

- [x] Every command has a test for execute and for undo.
- [x] Claude Code creates a map via MCP and reads its state.
- [x] Claude Code undoes and redoes a change via MCP, and the UI shows the same history.

### Phase 2 – DungeonDraft packs and asset browser

**Goal:** Purchased DungeonDraft packs can be loaded, searched and used on the map.

- PCK reader in TypeScript: header, file list, data; reference implementation is
  Dungeondraft-GoPackager
- Read `pack.json`, tag and set files, and wall, path, portal, light and terrain definitions
- Extract images once into a cache, with thumbnails
- Asset catalog: search, filter by tags and sets, asset kind
- Configurable pack folder; packs are only read, never modified; test run against the local pack
  collection with `pnpm test:packs` (local only, not in public CI)
- MCP: `list_packs`, `search_assets`; catalog as an MCP resource

**Done when:**

- [x] At least three real packs from different creators load without errors.
- [x] An object asset can be dragged from the browser onto the map.
- [x] Tests with a self-made mini pack run without real packs.

---

## Phases 3–5: Buildings and first Foundry export

### Phase 3 – Rooms and walls

**Goal:** Rooms of any shape, with clean, textured walls.

- Room tools: rectangle, polygon with arbitrary angles, circle and ellipse, free curves (Bézier)
- Add and subtract rooms with Clipper2; overlapping rooms produce one shared outer wall
- Subdivide curves for walls, with adjustable precision
- Wall texture from the pack as a band along the line, texture continues evenly, clean (mitred)
  corners
- Free walls that do not belong to a room
- Room floor with the style's default terrain
- MCP: `add_room`, `subtract_room`, `draw_wall`, `delete_element`

**Done when:**

- [x] A round room, an angled corridor and an L-shaped room merge without gaps or double walls.
- [x] Screenshot tests for acute angles, tight curves and corners.

### Phase 4 – Doors and windows

**Goal:** Portals snap into any wall, including angled and curved ones.

- Portal assets from the packs: door, double door, window, bars, archway
- Snap to the wall, aligned to the wall angle; the wall is cut out at that spot
- Properties: kind (door, secret door, window), state (open, closed, locked)
- Per door: state used for light baking, default "closed"
- MCP: `place_door`, `place_window`, `set_portal_state`

**Done when:**

- [x] A door in a round wall sits flush and rotates with the wall.
- [x] Moving a room moves its doors with it.

### Phase 5 – Export v1: PNG and Universal VTT

**Goal:** The first map lands in Foundry with walls and doors.

- PNG and WebP export at a selectable resolution (pixels per grid cell)
- Tiled export for large maps, so GPU texture size limits do not matter
- dd2vtt export: image, resolution, line of sight from walls, portals from doors and windows
- Test import into Foundry V14 via the Universal Battlemap Importer module; a comparison tool
  against DungeonDraft exports (it reads `.dungeondraft_map` samples internally; the app and MCP do
  not import DungeonDraft maps, Q-074)
- MCP: `export_png`, `export_dd2vtt`

**Done when:**

- [x] A test map with round and angled walls stands in Foundry, and walls and doors sit exactly
      on the image.
- [x] A test checks the dd2vtt file against a stored reference file.

---

## Phases 6–8: Look and light

### Phase 6 – Terrain brush and paths

**Goal:** Paint terrain like in DungeonDraft, with soft transitions.

- Splatmap: several terrain textures per map, blended through a mask in a shader
- Brush with size, softness, opacity and frayed edges; eraser
- Fill inside a room, terrain shapes as polygons
- Paths from the packs along curves: rivers, roads, cliff edges
- Water as its own layer with a shoreline
- MCP: `paint_terrain` (brush stroke as a point list), `fill_terrain`, `draw_path`

**Done when:**

- [x] A brush stroke across 4 textures runs smoothly at 60 frames per second on a 40×40 map.
- [x] A brush stroke is exactly one undo step.

### Phase 7 – Objects and shadows

**Goal:** Furnished rooms with a 3D feel.

- Place objects: rotate, scale, mirror, layers, tint
- Scatter brush for objects (rocks, plants, rubble) with random rotation and size
- Drop shadows for objects: direction, distance, softness, strength, global and per object
- Wall shadows: soft dark gradient along the inside of walls
- MCP: `place_asset`, `scatter_assets`, `set_shadow_style`

**Done when:**

- [x] 5,000 objects on one map stay smooth.
- [x] A screenshot test shows object and wall shadows at the expected strength.

### Phase 8 – Lights and baked light

_Done 2026-12-10 (accepted in Foundry V14; phase-08-lights.md)._

**Goal:** Light is baked into the map image and also exported to Foundry as light sources.

- Light sources: colour, bright and dim radius, intensity, light texture from the pack
- Visibility polygon per light from walls, doors (in their bake state) and windows (let light
  through)
- Soft shadow edges, optionally shadows from marked objects
- Light map: base image × (ambient light + sum of lights), optional subtle glow
- Live preview in the editor, full quality on export
- Extend dd2vtt export with lights; setting whether lights are exported as weak vision light or
  full light
- Export variants: with baked light, without, day and night
- MCP: `add_light`, `set_ambient`, `bake_preview` (returns an image)

**Done when:**

- [x] A tavern with a fireplace and windows looks the same in Foundry as in the editor, without
      double brightness.
- [x] Light visibly passes through a window, but not through a closed door.

---

## Phases 9–12: Claude integration, user interface, release and floors

### Phase 9 – Complete MCP and skills

_Done 2026-12-10 (crypt accepted in Lumencarta and Foundry; phase-09-mcp-skills.md)._

**Goal:** Claude builds a finished, lit map from a description and checks it itself.

- All commands as MCP tools, with clear descriptions and examples
- `render_preview` for regions or the whole map, also without the app running
- Procedural generators as commands: caves, room complexes, scattering; then refine by hand or
  with Claude
- Style presets: crypt, tavern, cave, castle (textures, asset groups, light values)
- Skill "dungeon design": grid sizes, room sizes, a focal point per room, light moods
- Skill "adventure to map": translate an adventure module's room descriptions into a map
- Setup guide for Claude Desktop and Claude Code
- Own Lumencarta asset pack format for new assets (own, freely licensed, or published by creators
  for Lumencarta): built for very large packs (index, thumbnails, footprint metadata, streaming).
  Designed in an ADR first. DungeonDraft packs are never converted into it (CLAUDE.md: packs are
  read-only, never re-packed). Added by the maintainer on 2026-12-09.
- Public plugin API as its own package, with documentation and stable versioning
- Plugins sandboxed in a Web Worker, permission system for files and network
- Plugin commands appear automatically as MCP tools
- Two example plugins (one generator, one exporter) and a plugin template
- Skill "write a plugin"

**Done when:**

- [x] From "crypt with 5 rooms, a trap and a water basin" Claude creates a map, checks it via
      preview and exports it as dd2vtt.
- [x] A Lumencarta-format pack with at least 10,000 assets loads, is searchable in the asset
      browser and its assets can be placed.

### Phase 10 – User interface

**Goal:** The editor is comfortable to use by hand, before it is released (Q-070).

- The maintainer's list of UI improvements, collected at the start of the phase; the phase plan
  groups and orders it
- Every change keeps the architecture rules: the UI only dispatches commands, every visible change
  gets a screenshot test

**Done when:**

- [ ] Every item of the maintainer's UI list is done and accepted on screenshots or in the app.
      (2026-12-13: UI-1 to UI-29 are done; open on purpose, the list still grows)

### Phase 11 – Polish and release

**Goal:** Installable versions for all three systems.

- Installers – NSIS (Windows), DMG (macOS), AppImage and .deb (Linux) – built by a release
  workflow. Paused until 2026-12-11; then started by the maintainer with two decisions: the macOS
  and Windows builds are not signed (nothing is bought for an open-source app), and there are no
  automatic updates (plan: phase-11-polish.md, part 2).
- Keyboard shortcuts, settings, crash reports, autosave
- Optional: own Foundry module or scene JSON as additional export paths
- Plugin manager: install, enable, disable, update plugins; confirm permissions on install

**Done when:**

- [x] A fresh install on each system loads packs, builds a map and exports it without manual
      steps. (checked by the release workflow with the .deb, AppImage, Windows installer and DMG,
      last for 0.18.2 on 2026-12-13; a check by hand on Windows and macOS comes later, Q-145)

### Phase 12 – Multiple floors

**Goal:** Buildings with cellar, ground floor and tower in one file, exported as a Foundry scene
with levels.

- Floor bar: create, rename, reorder, show and hide floors
- Show the floor below semi-transparently so walls line up
- Stairs, ladders and trapdoors as connections between floors
- Openings in the floor (galleries, holes) through which the floor below is visible
- Light is baked per floor
- Export per floor as PNG and dd2vtt; dd2vtt has no floors
- Export as a Foundry V14 scene with levels through the own Foundry module, which becomes
  mandatory here
- MCP: `add_level`, `set_active_level`, `connect_levels`

**Done when:**

- [x] A tower with three floors and stairs stands in Foundry as one scene, and tokens change
      floors via the stairs. (accepted by the maintainer, 2026-12-10)

---

## Phase 13: Mood

### Phase 13 – Mood

**Goal:** the mood of a professionally graded battle map (maintainer's reference, 2026-12-10):
cool, desaturated darkness, warm light, glowing candles, darker edges, painted gloom – baked into
the image, so Foundry shows the same.

- Colour grading of the whole map with presets ("Gloom", "Night", …) and a vignette
- Glow of lights
- Mood brush: paint darkness, tint or light with a soft brush
- MCP: `set_look`, `paint_mood`, `fill_mood`, `update_mood`
- Later: directional moon or sun light with long shadows, roofs, posts at wall corners

**Done when:**

- [x] A night tavern built in Lumencarta has the reference's kind of mood, in the editor and in
      Foundry. (accepted by the maintainer, 2026-12-11)

---

## Phase 14: Packs

### Phase 14 – Pack editor

**Goal:** artists and map makers make their own Lumencarta packs in the app and share or sell
them.

- A pack editor as its own area of the app: metadata, licence, cover; images added by drag and
  drop, sorted into kinds, tags and sets; wall and floor definitions
- Open an existing `.lcpack`, change it, save it as a new version (unchanged images copied byte for
  byte; removed assets named before saving)
- Check the pack before saving; try it on the map before saving
- No image editing; DungeonDraft packs stay read-only and cannot be copied from

**Done when:**

- [x] An artist's pack made in the app loads in another Lumencarta with every asset usable.
      (accepted by the maintainer, 2026-12-11)

---

## Phase 15: Roofs and directional light

### Phase 15 – Roofs and directional light

**Goal:** buildings with roofs that hide their inside in Foundry until a token enters, and maps lit
by the moon or the sun with long shadows baked into the image (Q-109).

- Roofs drawn with roof styles from packs, laid out as DungeonDraft does (measured first)
- Roofs in Foundry: in the level's foreground image, with the ceiling regions Foundry V14 uses
- Moon or sun light from one direction; walls, roofs and objects cast long shadows
- Roof styles in the pack editor
- MCP: `add_roof`, `update_roof`, `move_roof`, `set_sun`, `list_roof_styles`

**Done when:**

- [x] A village with roofed houses stands in Foundry as one scene: the roofs cover the houses and
      show the inside when a token enters. (accepted by the maintainer, 2026-12-11)
- [x] A moonlit map has long shadows of walls, roofs and objects, the same in the editor, the PNG
      and Foundry. (accepted by the maintainer, 2026-12-11)

---

## Phase 16: Live bridge

### Phase 16 – Live bridge: frame traces, controls by name, recorded actions

**Goal:** the editor's smoothness becomes measurable, tests find controls by name instead of
screen coordinates, and sessions can be recorded and replayed for bug reports (Q-094, Q-123).

- A frame trace per gesture (brush strokes, drags), through MCP
- Accessible names for every control; E2E helpers that refuse covered map points
- Recorded actions (start map and commands) that replay exactly, in the app and through MCP

**Done when:**

- [x] A brush stroke on a 100 × 100 map can be measured through MCP, and the result is written
      down.
- [x] Every control has an accessible name, checked by a test.
- [x] A recorded session replays into the same map, exactly. (accepted by the maintainer, 2026-12-11)

---

## Phases 17–18: Colours and editing

### Phase 17 – Colours and faster editing (version 0.17)

**Goal:** pack images can be recoloured, and building a map by hand becomes faster. The ideas come
from DungeonDraft mods the maintainer uses.

- Tint only the colourable part of an object; tint, hue, saturation, brightness and contrast for
  objects, walls, paths, floors and doors
- Select several elements of any kind, picker, select similar, align and distribute
- Paths: reverse, mirror and shift the texture, pointed ends, smoothness
- Painted floors with soft edges

**Done when:**

- [x] A bed with a red blanket becomes a bed with a blue blanket and wooden posts, in the editor
      and in the PNG.
- [x] Objects, walls, paths, floors and doors can be recoloured, by hand and through MCP.
- [x] Picking, selecting alike elements and aligning work by hand, each change in one undo step.
- [x] Paths can be reversed and pointed, and painted floors fade out at their edge.

### Phase 18 – Tracing image, gradients, terrain colours (version 0.18)

**Goal:** rebuilding a map from a picture, scattering around things, and finer recolouring.

- A tracing image per floor, under or over the map, fitted to the grid; also for Claude
- Scattering keeps paths, water, buildings and objects free
- Colours of terrain textures
- Colour gradients by brightness, with import and export

**Done when:**

- [x] A picture can be laid into a map and fitted to its grid, and Claude can compare its map with it.
- [x] A meadow can be scattered around a path, a pond and a house without an object on them.
- [x] Terrain textures can be recoloured, also mostly transparent ones.
- [x] Gradients can be applied, saved, exported and imported.

---

## Phase 20: Text and import

### Phase 20 – Text on maps, One Page Dungeon import (version 0.19)

**Goal:** labels and game master's notes on maps, and dungeons from Watabou's generator as Lumencarta maps.

- Text elements with built-in fonts, outline and box; texts only for the game master
- Importers through the extension registry; the first reads One Page Dungeon files

**Done when:**

- [ ] A label looks the same in the editor, the PNG and Foundry.
- [ ] A map exports with and without the game master's texts.
- [ ] A dungeon from the generator opens as a map that matches its picture and works in Foundry.

---

## Risks and decisions

The biggest risk is graphics performance on Linux. It is therefore measured in phase 0, not at
the end.

| Risk                                                             | Mitigation                                                                                                                                      | Checked in |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| On Linux, Tauri uses WebKitGTK, whose WebGL performance can vary | Early performance test with 5,000 sprites; if insufficient, switch to Electron (same code, bundled Chromium)                                    | Phase 0    |
| Large maps exceed the GPU's maximum texture size                 | Tiled export, tiles are stitched at the end                                                                                                     | Phase 5    |
| dd2vtt has no window type, only portals                          | Check how the Foundry importer handles portals; if needed export windows as wall segments with their own marker and fix up in the import module | Phase 5    |
| Double light: baked light plus Foundry light                     | Export lights as weak vision light; export option for full light                                                                                | Phase 8    |
| Some creators' packs deviate from the standard                   | Test collection with packs from several creators, tolerant reader with clear messages                                                           | Phase 2    |
| Image preview without a running app needs windowless rendering   | Use a hidden app window or headless Chromium via Playwright                                                                                     | Phase 9    |
| Third-party plugins can do damage or slow down the editor        | Web Worker without access to internals, permissions only after approval, time limits for plugin calls                                           | Phase 9    |
| macOS requires signing and notarization                          | Decided 2026-12-11: unsigned (ad-hoc) builds with install notes; no Apple developer account                                                     | Phase 11   |

### Decisions

- **Test collection:** A large pack collection exists locally on the maintainer's machine. The
  test selection for `pnpm test:packs` comes from it; public CI uses only the self-made mini pack.
- **UI:** Svelte 5.
- **License:** Open source under MIT, so plugins may use any license. Purchased packs and images
  extracted from them never go into the repository.

## Code quality and verification

When Claude writes the code, verification is the bottleneck, not writing. Therefore: no feature
without an automatic way to verify it, and DungeonDraft itself is the reference for correct
behaviour. The rules follow Anthropic's report on migrating the Messages API to Rust.

| Principle from the report                         | Implementation in this project                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The running legacy system is the oracle           | DungeonDraft is the reference: build test maps there, export PNG and dd2vtt, read the same map with the internal measuring reader and export it in Lumencarta, compare results |
| Compare at every pipeline step (checkpoints)      | Separate comparison per layer: wall geometry, portals, terrain mask, light map, final image. A difference points straight at one package                                       |
| Group differences by fingerprint                  | Group by layer, kind of difference and asset; one bug yields one group                                                                                                         |
| Every fix brings a test that fails before         | Mandatory for every bug fix, including Claude Code's                                                                                                                           |
| Humans review at the seam                         | The maintainer reviews every PR. Reference images and reference files change only with the maintainer's approval                                                               |
| Reviewers reward identical output, not good fixes | No shortcuts that only make a test green; when in doubt, report an open question rather than a fix                                                                             |
| Corrections become rules                          | Every correction by the maintainer becomes a rule in CLAUDE.md, a lint rule or a test                                                                                          |
| Do not guess, replicate behaviour exactly         | Behaviour of DungeonDraft and Foundry is measured and documented in `docs/behavior/`, never assumed                                                                            |

### Quality tools from phase 0

- TypeScript strict with `noUncheckedIndexedAccess`, no `any`
- ESLint strict; dependency-cruiser enforces the package boundaries from the project structure
- Property-based tests with fast-check for geometry and commands: unions without gaps, no
  self-intersections, undo restores the state exactly
- Fuzzing of the PCK reader with corrupt files: never a crash, always a clear message
- Screenshot tests with a fixed tolerance, in CI on all three systems
- Test coverage at least 90 % in `core`, `geometry`, `ddpack` and `export`; mutation testing with
  Stryker for `core` and `geometry`
- CI blocks every merge with errors; small PRs; architecture decisions as short ADRs in
  `docs/adr/`

Anthropic moved to Rust for server performance; for this project the verification principle is
what matters. Compute-heavy parts such as the PCK reader may later move into Tauri's Rust backend
if measurements suggest it.

Source: Migrating the Messages API to Rust (Anthropic).

## Working with Claude Code

Each phase is built in its own sessions: plan first, then implement, then verify. A phase is
complete only when every item under "Done when" is checked. The step-by-step workflow, including
how several agents on different machines coordinate, is in [CONTRIBUTING.md](../../CONTRIBUTING.md).

### Prompt template for starting a phase

```markdown
Read CLAUDE.md and docs/plan/ROADMAP.md. We are starting phase <N> – <name>.

1. First write an implementation plan for this phase in docs/plan/phase-<NN>-<slug>.md:
   files, data structures, commands, MCP tools and tests. Wait for my approval.
2. Then implement the plan in small steps, each with tests.
3. At the end, check every item under "Done when" and show me the screenshots.
```
