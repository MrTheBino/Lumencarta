# Phase 5 – Export v1: PNG and Universal VTT: implementation plan

**Plan state:** done – accepted by the maintainer on 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 5](ROADMAP.md#phase-5--export-v1-png-and-universal-vtt)
**Measurements:** [docs/behavior/dungeondraft-dd2vtt.md](../behavior/dungeondraft-dd2vtt.md)

## Goal

The first map lands in Foundry with walls and doors.

## Done when (from the roadmap)

- [x] A test map with round and angled walls stands in Foundry, and walls and doors sit exactly
      on the image. (Maintainer, 2026-12-09: doors and layout correct; windows become doors.)
- [x] A test checks the dd2vtt file against a stored reference file.
      (`packages/export/test/reference.test.ts`, Q-028.)

Additional exit checks derived from CLAUDE.md and the measurements:

- [x] Importing the DungeonDraft test maps (walls and doors) and exporting them again gives the
      same walls and portals as DungeonDraft's own `.dd2vtt` (comparison per layer: walls,
      portals), with grouped differences.
- [x] Large maps export without hitting the GPU texture limit (tiled rendering).

## Design (ADR-0013 in P5-02)

### `packages/export` (headless)

- **dd2vtt writer:** `toDd2vtt(map, floorId, { pixelsPerGrid, image })` builds the JSON as
  measured: `format 0.3`, resolution, `line_of_sight` (room rings and free walls, cut at every
  non-secret portal, in cells; uncut closed walls repeat their first point), `portals` (centre,
  both ends, rotation, `closed` from the state, `freestanding: false`), `environment`, empty
  `lights` (phase 8), `image` base64. Pure; coordinates rounded to 1/256 cell like DungeonDraft.
- **Secret doors:** exported as walls (the line continues), so players cannot open them; Foundry
  secret doors need the own module (phase 11/12). See Q-026.
- **Windows (Q-026):** exported as portals, like DungeonDraft.
- **Renderer interface:** `export` asks for the image through `MapImageRenderer` (implemented by
  the desktop app; phase 9 adds a windowless one), so `export` stays free of PixiJS.

### Tiled image export (desktop)

- The map is rendered at `pixelsPerGrid` in tiles no larger than the GPU's maximum texture size
  (and at most 4096 px), each tile read back as pixels.
- The Rust shell stitches the tiles row by row into the final PNG or WebP file (streamed, so a
  large map never sits in the webview's memory as one image); for dd2vtt the PNG is embedded.
- Export settings: pixels per grid (default 256, e.g. 100 or 140 for Foundry), format (PNG,
  WebP, dd2vtt), grid on/off in the image (default off).

### Import of `.dungeondraft_map` walls and doors (`packages/export`, importer)

- Registered as an importer in the extension registry (CLAUDE.md rule 7).
- DungeonDraft walls become Lumencarta free walls (open or closed) with their texture (pack or
  a built-in replacement for DungeonDraft's own textures); their portals become portals anchored
  by `wall_distance`. Floors, objects and other content follow in phase 11 (complete import).

### Comparison tool (local, `pnpm test:packs`)

- For a `.dungeondraft_map` and DungeonDraft's `.dd2vtt` of the same map: import, export our
  dd2vtt, and compare walls and portals point by point (tolerance 1/256 cell); differences are
  grouped by layer (walls, portals) and kind (missing, extra, moved, different width).

### Desktop and MCP

- Menu **Export…**: dialog with format, pixels per grid, grid on/off, file path; progress while
  tiles render.
- **Import…** for `.dungeondraft_map` (walls and doors).
- MCP `export_png` and `export_dd2vtt` (path, pixels per grid). They need the running app in
  phase 5 (live mode); without it they explain that rendering without the app comes in phase 9
  (Q-027).

## Tasks

| ID    | Task                                                                                | Depends on         |
| ----- | ----------------------------------------------------------------------------------- | ------------------ |
| P5-01 | Measure DungeonDraft's dd2vtt (done: `dungeondraft-dd2vtt.md`)                      | –                  |
| P5-02 | ADR-0013 export architecture                                                        | approval           |
| P5-03 | dd2vtt writer with tests and a reference file                                       | P5-02              |
| P5-04 | `.dungeondraft_map` importer for walls and doors                                    | P5-02              |
| P5-05 | Comparison tool against DungeonDraft's dd2vtt; run on the test maps                 | P5-03, P5-04       |
| P5-06 | Tiled rendering in the desktop app, stitching in Rust, PNG/WebP/dd2vtt files        | P5-03              |
| P5-07 | Export and import dialogs                                                           | P5-06              |
| P5-08 | MCP `export_png`, `export_dd2vtt`                                                   | P5-06              |
| P5-09 | Acceptance in Foundry V14: test map with round and angled walls, doors on the image | P5-07 (maintainer) |

## Open questions for this phase

- **Q-026:** windows and secret doors in dd2vtt – resolved: windows as portals, secret doors as
  walls.
- **Q-027:** MCP export without the app – resolved: live mode only until phase 9.
- Foundry V14 with the Universal Battlemap Importer is needed for P5-09: installed (maintainer,
  2026-12-09).

## Out of scope

Lights in dd2vtt (phase 8), own Foundry module or scene JSON (phase 11/12), complete
`.dungeondraft_map` import (phase 11), rendering without the app (phase 9).

## Implementation notes

- **P5-03 (2026-12-09):** `toDd2vtt` in `packages/export/src/dd2vtt.ts`. Wall cutting is shared with
  the renderer through `cutHostLine` (core). The rectangular room of DungeonDraft's 12×8 test map,
  rebuilt with commands, gives exactly DungeonDraft's walls and portals
  (`packages/export/test/dd2vtt.test.ts`). Reference file awaiting approval (Q-028).
- **P5-04 (2026-12-09):** `importDungeondraftMap` in `packages/export/src/import/`. Each level
  becomes a floor with a layer "Walls"; walls become free walls, wall portals become doors or
  windows. A portal's anchor is its `position` projected onto segment `point_index`, because
  DungeonDraft rounds `wall_distance` to six decimals (an import from `wall_distance` was 0.0005
  units off); `wall_distance` is the fallback. Windows are recognised by "window" in the texture
  file name (DungeonDraft's own rule is not measured; it only affects the kind inside Lumencarta).
  DungeonDraft's built-in textures are replaced by Lumencarta's built-ins with a warning. Corrupt
  input is fuzzed: it imports or raises `DungeondraftImportError`.
- **P5-05 (2026-12-09):** `compareDd2vtt` groups differences by layer (walls, portals) and kind
  (missing, extra, bounds, state). The comparison runs locally in `pnpm test:packs` with
  `LUMENCARTA_DD_SAMPLES` (pairs `<name>.dungeondraft_map` + `<name>.dd2vtt`) instead of a separate
  `pnpm compare:dd` command. Result for `beispiel_12x8`: 35 wall segments and 3 portals match, no
  differences.
- **P5-06 (2026-12-09):** `renderMapImage` (render) draws the map without camera and overlay into
  tiles of at most the GPU limit (4096) and hands bands of whole rows (≤ 64 MB) to an
  `ExportSink`. The Rust shell (`src-tauri/src/export.rs`) streams PNG rows to a temporary file,
  embeds the PNG as base64 for dd2vtt without holding it in memory, and collects WebP (format limit
  16383 px per side) in memory. Exports are renamed into place when complete; nothing remains after
  a cancel or error. Tiles differ from a one-pass render by at most one step per channel (GPU
  rounding, Q-029); the e2e test checks that and the orientation.
- **P5-07 (2026-12-09):** Top bar buttons **Import…** (`.dungeondraft_map`, read by the Rust
  command `read_import_file`) and **Export…** (panel: format, pixels per grid cell, floor, grid,
  image size, WebP limit, progress). Imported maps replace the open map through
  `EditorSession.adoptMap` (no path, fresh history); import warnings are listed one per line in the
  message banner. Reference images await approval (Q-030).
- **P5-08 (2026-12-09):** Session protocol op `export` (core). A host passes an `export` handler
  to `handleSessionRequest`; the app runs `EditorController.exportMap`, the headless MCP server
  answers `needs_app` (Q-027). MCP tools `export_png` and `export_dd2vtt` (pixels per grid default:
  the map's cell size). The bridge gives exports 600 s instead of 30 s. `pnpm live-check` creates
  rooms and doors (one on a curved wall), exports both formats through the real app and checks
  the embedded PNG, the door count and that the image is upright (WebKitGTK read-back).
  `LUMENCARTA_LIVE_CHECK_OUT=<dir>` keeps copies of the exported files.
- **Observed (2026-12-09):** once, under a full parallel e2e run, `editor.spec.ts` "mouse wheel zooms
  around the cursor" timed out waiting for the canvas to be stable (no pixel difference). It
  passed 8 times alone and in the next full runs. Not changed; watch whether it recurs.
