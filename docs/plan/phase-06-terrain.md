# Phase 6 – Terrain brush and paths: implementation plan

**Plan state:** done – accepted by the maintainer on 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 6](ROADMAP.md#phase-6--terrain-brush-and-paths)
**Measurements:** to do in P6-01 (`docs/behavior/dungeondraft-terrain.md`)

## Goal

Paint terrain like in DungeonDraft, with soft transitions; paths along curves; water with a
shoreline.

## Done when (from the roadmap)

- [x] A brush stroke across 4 textures runs smoothly at 60 frames per second on a 40×40 map.
      (`docs/behavior/perf-terrain-brush.md`: 60 fps, 2.2 ms work per frame.)
- [x] A brush stroke is exactly one undo step. (e2e `terrain.spec.ts`, perf scene.)

Additional exit checks derived from CLAUDE.md:

- [x] Terrain mask, paths and water of the DungeonDraft sample maps, imported from
      `.dungeondraft_map`, match DungeonDraft's PNG export per layer (terrain mask, paths, water
      compared separately; differences grouped).
- [x] Every new command: execute and undo tests (undo restores the state exactly, property-based)
      and an MCP tool; screenshot tests, zoomed in where elements are small.

## What is known already

From the existing sample maps (`.dungeondraft_map`, format 3), not yet measured in images:

- Each level has one `terrain` with `texture_1` … `texture_4` (8 with `expand_slots`),
  `smooth_blending` and a `splat` (`PoolByteArray`): **4 × 4 splat pixels per cell**, 4 bytes
  (RGBA) per pixel, one weight per texture slot. All three samples are unpainted (only slot 1).
- `paths` and `water` exist per level; all samples are empty.
- The packs in the maintainer's collection hold 2,242 terrain textures (16 packs), 2,578 path
  textures (33 packs) and 44 materials (3 packs).
- DungeonDraft's own terrain textures (`res://textures/terrain/…`) are not available to
  Lumencarta: we need our own CC0 built-ins.

## Measurements needed first (P6-01)

The maintainer makes small sample maps in DungeonDraft and exports them as PNG at 256 px per cell:

1. **Terrain:** 4 terrain slots; one hard and one soft brush stroke; a filled area; one stroke
   with `smooth_blending` on and one off (two maps, or two exports).
2. **Paths:** a straight road, a curved river, a closed loop; from a pack and from DungeonDraft's
   built-ins.
3. **Water:** one lake with the default shoreline, one with the border disabled.

Measured from these (docs/behavior): splat resolution and blending (bilinear or not, noise),
terrain texture scale (1:1 like tilesets?), brush falloff, path storage (points, width, texture
orientation, end caps, smoothing), water storage and shoreline look.

## Design (ADR-0014 in P6-02, after the measurements)

### Model (`packages/core`)

- **Terrain** is an element kind `terrain` on a layer (normally the floor's bottom layer), so it
  uses commands, undo, the file format and the registry like everything else:
  - `slots`: 4 or 8 texture refs (pack or built-in);
  - `splat`: a raster of weights per slot at a fixed resolution per cell (DungeonDraft: 4; final
    value after Q-032), stored as **tiles of 64 × 64 splat pixels**; tiles that are entirely the
    default (slot 1) are not stored.
- **Brush** (pure, deterministic, in `packages/geometry`): a stroke (point list) with size,
  softness, opacity, fray (deterministic noise seeded from the stroke) and target slot, or erase.
  The same function runs in the editor while painting and in the command, so the preview and the
  result are identical.
- **Commands:** `terrain.paint` (one stroke = one command = one undo step), `terrain.fill`
  (polygon or a room's area, optional soft edge), `terrain.setSlot`. Inverses are patches of the
  changed tiles, so undo restores exactly.
- **Paths:** element kind `path`: curve (points with handles, like room curves), texture, width,
  closed flag. Drawn as a band along the flattened curve (reusing the wall band geometry).
- **Water:** element kind `water`: polygons (areas with holes, like rooms), deep and shallow
  colour, shoreline on or off.
- **File format version 5** with the new kinds and a migration from version 4 (identity).

### Rendering (`packages/render`)

- Terrain: one mesh over the map with a splat shader: the splat raster as one or two RGBA
  textures (4 or 8 slots), each terrain texture repeated at its measured scale, weights blended
  per pixel. Terrain is drawn below rooms.
- While painting, only the changed splat tiles are re-uploaded (texture sub-region), so a stroke
  stays at 60 fps.
- Paths and water as meshes; water with a shoreline band.

### Desktop

- Terrain tool: slot picker (pack terrain assets and built-ins), brush size, softness, opacity,
  fray, eraser; fill-room action. Path tool (click points, drag handles) and water tool (shapes
  like rooms).

### MCP

`paint_terrain` (stroke as a point list), `fill_terrain`, `set_terrain_slot`, `draw_path`,
`add_water`.

### Import

The `.dungeondraft_map` importer learns terrain (slots, splat), paths and water. The comparison
runs locally against the maintainer's DungeonDraft exports.

## Tasks

| ID    | Task                                                                                  | Depends on          |
| ----- | ------------------------------------------------------------------------------------- | ------------------- |
| P6-01 | Measure terrain, paths and water in DungeonDraft (needs the maintainer's sample maps) | samples             |
| P6-02 | ADR-0014 terrain, paths and water model                                               | P6-01               |
| P6-03 | Built-in CC0 terrain and path textures                                                | –                   |
| P6-04 | Core: terrain element, splat tiles, brush, `terrain.*` commands, format v5            | P6-02               |
| P6-05 | Render: splat shader, incremental tile upload                                         | P6-04               |
| P6-06 | Desktop: terrain tool with live preview; performance measurement (40×40, 4 textures)  | P6-05               |
| P6-07 | Paths: model, command, rendering, tool                                                | P6-02               |
| P6-08 | Water: model, command, rendering with shoreline, tool                                 | P6-02               |
| P6-09 | MCP tools and tests                                                                   | P6-04, P6-07, P6-08 |
| P6-10 | Import terrain, paths and water from `.dungeondraft_map`; per-layer comparison        | P6-04, P6-07, P6-08 |
| P6-11 | Screenshot tests; acceptance by the maintainer                                        | all                 |

## Open questions for this phase

- **Q-032:** splat resolution – resolved: 4 × 4 per cell like DungeonDraft.
- **Q-033:** water – resolved: stays in phase 6 as the last task.
- **Q-034:** splat storage – resolved: 64 × 64 tiles in the JSON, run-length encoded, base64.

## Out of scope

Lighting and shadows on terrain (phase 8), cave tool, materials (`textures/materials`, a later
phase), terrain in the dd2vtt image (works automatically through the map image).

## Implementation notes

- **P6-01 (2026-12-09):** measured in `docs/behavior/dungeondraft-terrain.md` from
  `beispiel_terrain` and `beispiel_terrain2`. Still open: `smooth_blending: false`, open paths and
  path options, water.
- **P6-03 (2026-12-09):** built-ins `terrain-dirt`, `terrain-grass`, `terrain-sand`,
  `terrain-rock` (512 px, seamless: every noise octave wraps at a divisor of 512) and
  `path-trail`, `path-cobble` (512 × 96 strips) in `scripts/make-builtin-textures.mjs`.
- **P6-04 (2026-12-09):** `packages/core/src/terrain/` (codec, raster, brush) and
  `elements/terrain.ts`; commands `terrain.paint`, `terrain.fill`, `terrain.setSlot`. A stroke's
  coverage comes from the distance to the whole polyline, so point density does not matter (test).
  Rounding ties go to the painted slot. Commands that would change nothing fail with the new code
  `no_change` instead of adding an empty undo step. Format version 5; the example map gained the
  terrain `id-11` (reference awaiting approval, Q-035). Base64 moved to core (export re-exports
  it).
- **P6-05 (2026-12-09):** `packages/render/src/terrain-view.ts`. One quad over the map with a GLSL
  shader; the splat is one RGBA texture per 4 slots covering the map exactly, with linear
  filtering and clamp-to-edge, which is the measured bilinear interpolation between splat pixel
  centres. Changed tiles are uploaded as row ranges (`BufferImageSource.update(start, end)`,
  PixiJS 8.23) instead of per-tile meshes. Missing slot textures draw in the placeholder colour.
  Once a layer has terrain, slot 1 covers the whole map (as in DungeonDraft). Reference image
  awaiting approval (Q-036).
- **P6-06 (2026-12-09):** terrain tool (T) with a panel for slots, slot textures (built-ins and
  pack terrain, filterable), size, softness, opacity and fray, and a brush outline. A stroke is
  painted live with `StrokePainter` into a copy of the terrain shown instead of the document; on
  release it is one `terrain.paint` with the same points and seed. `paintStroke` uses the same
  class, so preview and result are identical (property test; e2e compares the canvas before and
  after release). Painting over identical terrain (`no_change`) is not shown as an error.
  Performance: 60 fps (`perf-terrain-brush.md`). Also fixed: the floor style list offered door,
  window (and now terrain and path) textures (e2e test fails without the fix). Reference image of
  the panel awaiting approval (Q-037).
- **P6-07 (2026-12-09):** `pathCurve` (geometry): quadratic uniform B-spline, open paths clamped to
  their end points (measured, `dungeondraft-terrain.md`). Element `path` (points, closed, texture,
  width or null = texture height), command `path.draw` / MCP `draw_path`, file format version 6.
  Drawn as a band (mitre joins) in the floor pass: over terrain and room floors in element order,
  under walls. Path tool (P): click points, Enter or click the first point; preview shows the
  smoothed curve. Found and fixed a gap at band corners (Q-038).
- **P6-09 (2026-12-09):** MCP tools come from the commands (`paint_terrain`, `fill_terrain`,
  `set_terrain_slot`, `draw_path`); `list_wall_styles` also lists built-in terrain and path
  textures. New session op `importDungeondraft` and MCP tool `import_dungeondraft_map` (headless:
  node file access; app: Rust `read_import_file`).
- **P6-10 (2026-12-09, terrain and paths):** the importer reads terrain (slots, splat into tiles;
  DungeonDraft's built-in textures mapped by name) and paths onto a layer "Ground" below "Walls".
  `packages/mcp/scripts/dd-compare.mjs` compares the running app's export with DungeonDraft's PNG
  per area. It found that DungeonDraft ignores terrain texture alpha: terrain textures are now
  loaded without premultiplication (`TextureCache.get(…, straight)`), regression test
  `e2e/terrain-alpha.spec.ts` (fails without the fix: 17, 30, 11 instead of 90, 160, 60).
  Result: terrain mean 3.1 levels, path area 4.0 (`dungeondraft-terrain.md`). Water follows with
  P6-08.
- **P6-08 (2026-12-09):** water element, `water.add` / `add_water` (merges touching water),
  `water.subtract` / `subtract_water` (islands), file format 7, water tool (A) with "Cut island".
  Rendering per ADR-0014 item 7; `offsetArea` and `distanceToEdges` in geometry. The importer reads
  the water tree (islands as holes, water inside islands as separate bodies; island winding in the
  file may match the lake's, so islands are subtracted). Compared with DungeonDraft: fill within
  2.5 levels, shoreline zone same mean colour (`dungeondraft-water.md`). Reference images await
  approval (Q-039).
- **Acceptance (2026-12-09):** accepted by the maintainer. Follow-up request: paths should be
  editable after drawing (handled as a phase 6 follow-up before phase 7 code).
- **Follow-up: editing paths (2026-12-09, maintainer request):** command `path.update` / MCP
  `update_path` (points, closed, texture, width; one undo step). In the path tool: click a path to
  select it (control polygon and handles), drag a handle (live preview, one step on release),
  double-click the control polygon to insert a point, right-click a handle to remove it, Escape
  deselects; the toolbar texture applies to the selected path. Double clicks are detected in the
  controller (PixiJS gives no click count on pointerdown). Reference image awaits approval (Q-040).
