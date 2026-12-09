# Phase 7 – Objects and shadows: implementation plan

**Plan state:** done – accepted by the maintainer on 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 7](ROADMAP.md#phase-7--objects-and-shadows)
**Measurements:** [dungeondraft-objects.md](../behavior/dungeondraft-objects.md),
[dungeondraft-shadows.md](../behavior/dungeondraft-shadows.md)

## Goal

Furnished rooms with a 3D feel.

## Done when (from the roadmap)

- [x] 5,000 objects on one map stay smooth. (`perf-objects.md`: 60 fps, little headroom.)
- [x] A screenshot test shows object and wall shadows at the expected strength. (`shadows.png`, Q-046.)

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests (property tests for scatter) and an MCP tool;
      zoomed screenshot tests for small visual elements (shadows, handles).
- [x] Objects imported from the DungeonDraft samples sit where DungeonDraft draws them (rotation,
      scale, tint), compared per layer with `dd-compare`.

## What is known

- Assets can already be placed (`asset.place`: position, rotation in degrees clockwise, scale),
  drawn at native size × cell size / 256 × scale (Q-019), and removed.
- DungeonDraft's `rotation` has the same sign as ours (radians, clockwise); mask images (red
  channel only) are tinted as red × tint (measured, `dungeondraft-objects.md`).
- **Shadows are Lumencarta's own design** (maintainer, `dungeondraft-shadows.md`): DungeonDraft's
  shadows are poor; map makers fake them with objects and paths. Their look is decided through
  screenshots, not by comparison with DungeonDraft.

## Measurements needed (P7-01, maintainer)

One small DungeonDraft map exported as PNG at 256 px per cell with:

1. one ordinary coloured object tinted (`custom_color`), and the same object untinted;
2. one object mirrored, and one mirrored and rotated (for example 30°).

This settles tint on RGB images and the mirror axis for the importer. Everything else in this
phase can be built before.

## Design (ADR-0015)

### Model (`packages/core`)

- Asset elements gain `mirror` (horizontal, before rotation; to be confirmed by P7-01), `tint`
  (`rrggbb` or null) and `shadow` (`'default'`, `'none'`, or own values).
- **Shadow style per map** (Q-044): `shadows.objects` = direction (degrees), distance (cells),
  softness (cells), strength (0–1), colour; `shadows.walls` = width (cells), strength, colour,
  on/off. File format version 8: the migration from version 7 **adds the defaults** (first
  migration that changes data; tested).
- Commands:
  - `asset.place` gains `mirror`, `tint`, `shadow`;
  - `asset.update` (position, rotation, scale, mirror, tint, shadow, layer, order) for one or
    several assets: one undo step;
  - `assets.scatter`: a brush stroke or an area, a list of assets, density, random rotation and
    scale ranges, minimum spacing, seed; creates all objects in **one** command (Q-043);
  - `map.setShadowStyle`.

### Rendering (`packages/render`)

- **Tint:** multiply per channel (mask images: red × tint, as measured; RGB images after P7-01).
- **Object shadows** (performance): per layer, all shadow-casting objects are drawn again as black
  silhouettes into one shadow container, offset by direction × distance, with **one** blur filter
  for the whole container and the strength as alpha. Objects with their own shadow values get
  their own group. Shadows fall on everything below the object's layer.
- **Wall shadows:** a darkness field (like the water colour field): strength × (1 − d / width) by
  distance to the wall, on the inside of rooms and on both sides of free walls, drawn under the
  walls and above the floors.
- **5,000 objects:** a perf scene (`LUMENCARTA_SCENE=objects-perf`) with 5,000 objects, shadows
  on, panning and zooming; measured in the real app like phase 6.

### Desktop

- **Select tool (extended on the maintainer's request, 2026-12-09):** selects **any element**:
  objects, rooms, free walls, doors and windows, paths, water. A properties panel shows what the
  selected element has and changes it as one undo step each: wall and floor texture and corner join
  of rooms; texture, join and open/closed of free walls; door and window texture, kind and state;
  path texture and width; water colours, blend and shoreline; for objects the asset image itself
  (swap), rotation, scale, mirror, tint and shadow. Rooms and walls get a per-element wall shadow
  switch (default / none). New commands for the style changes (`room.setStyle`, `wall.setStyle`,
  `portal.setStyle`, `water.setStyle`; `asset.update` gains `pack` / `path`).
- **Select tool, objects:** click or drag a box to select objects; move by dragging; handles to rotate and
  scale; buttons and keys for mirror, delete, bring forward or backward, move to another layer; an
  object panel with rotation, scale, tint, shadow (default, none, own).
- **Scatter tool:** paint with the assets chosen in the browser (several can be chosen), with
  density, rotation and scale ranges; one stroke = one undo step.
- **Shadow panel** (in the map panel): global object and wall shadow settings with a live preview.

### MCP

`place_asset` (extended), `update_assets`, `scatter_assets`, `set_shadow_style`.

### Import

DungeonDraft objects: position, rotation (radians → degrees), scale, mirror, tint, layer (onto
layers named like DungeonDraft's). DungeonDraft's `object_shadow` and `wall_shadow` are not
taken over: imported maps already contain hand-made shadows (`dungeondraft-shadows.md`).

## Tasks

| ID    | Task                                                                                  | Depends on   |
| ----- | ------------------------------------------------------------------------------------- | ------------ |
| P7-01 | Measure tint on RGB images and mirror (maintainer's sample)                           | sample       |
| P7-02 | ADR-0015 objects and shadows                                                          | approval     |
| P7-03 | Core: asset mirror, tint, shadow; `asset.update`; shadow style; format v8 (migration) | P7-02        |
| P7-04 | Core: `assets.scatter` (deterministic, seeded, spacing) with property tests           | P7-02        |
| P7-05 | Render: tint, object shadows (grouped blur), wall shadows                             | P7-03        |
| P7-06 | Desktop: select tool, handles, object panel                                           | P7-03        |
| P7-07 | Desktop: scatter tool; shadow panel                                                   | P7-04, P7-05 |
| P7-08 | Performance: 5,000 objects with shadows in the real app                               | P7-05        |
| P7-09 | MCP tools and tests                                                                   | P7-03, P7-04 |
| P7-10 | Import of objects from `.dungeondraft_map`; comparison with `dd-compare`              | P7-01, P7-03 |
| P7-11 | Screenshot tests (shadows zoomed); maintainer chooses the shadow look; acceptance     | all          |

## Open questions for this phase

- **Q-041:** default shadow look – resolved: proposed defaults, tuned on screenshots.
- **Q-042:** keys – resolved: E select, B scatter, X mirror, Delete, [ ], Ctrl+D.
- **Q-043:** scatter – resolved: one command `assets.scatter`.
- **Q-044:** shadow style – resolved: per map, override per object.

## Out of scope

Lights and baked light (phase 8); shadows cast by lights (phase 8); object groups and prefabs
(later); the DungeonDraft shadow flags on import (not used).

## Implementation notes

- **P7-01 (partly, 2026-12-09):** rotation sign and mask tint measured from `beispiel_10x10`
  (`dungeondraft-objects.md`). RGB tint and mirror wait for the maintainer's sample.
- **P7-03 (2026-12-09):** `MapState.shadows` (`ShadowStyle`, defaults `DEFAULT_SHADOWS`, 45° =
  lower right); asset `mirror`, `tint`, `shadow`; commands `asset.update` (several assets, move,
  reorder, change layer; one step via the new internal `layers.patchMany`, which applies several
  layer patches and undoes them in reverse) and `map.setShadowStyle`. File format 8: `migrateTo8`
  adds the defaults (first migration that changes data); the older reference tests now expect
  `migrateTo8(old map)`, and a separate test checks that removing the added values gives the v7
  map back. Reference awaiting approval (Q-045). Also fixed: TerrainView destroyed textures while
  its shader still held them (PixiJS warning in e2e).
- **P7-04 (2026-12-09):** `assets.scatter` / `scatter_assets`: brush stroke (points, size) or shape,
  density per cell, minimum spacing, rotation and scale ranges, random mirror, seed (default from
  the stroke, so repeatable). IDs are `<idPrefix>-1 …` (the prefix is generated). At most 2,000
  objects per call. Property test: objects inside the brush, spacing kept, undo exact.
- **P7-05 (2026-12-09):** tint (sprite tint), mirror (negative x scale before rotation), object
  shadows (silhouettes grouped by softness/strength/colour per layer, one `BlurFilter` per group
  whose strength follows the zoom via `FloorContent.setZoom`), wall shadows (`shadeField` darkness
  field: inside rooms clipped to the room, both sides of free walls). Export tiles are rendered
  with a margin (3 × softness + distance) and cropped, so blurred shadows have no seams at tile
  edges. 9 references regenerated and `shadows.png` added (Q-046). Once, a full parallel e2e run
  failed the two asset screenshot tests; they passed 12 times alone and in three further full runs.
- **P7-06 core (2026-12-09):** `room.setStyle`, `wall.setStyle`, `portal.setStyle` (a changed width
  stays on its wall), `water.setStyle`, `asset.replace` (swap the image, keep everything else);
  optional `wallShadow: "none"` on rooms and free walls (file format 9, identity migration;
  reference awaiting approval, Q-047).
- **P7-06 desktop (2026-12-09):** select tool (E). Click picks the topmost element under the
  pointer in this order: objects (exact rotated image box; `TextureCache.sizeOf`), doors and
  windows, paths, free walls, water, rooms. Drag moves objects (several at once), rooms and walls
  with a live preview, one step on release. Shift+click adds objects; Delete, X (mirror), [ ]
  (order), Ctrl+D (duplicate, one step), Escape. Properties panel per kind: objects (replace the
  image by dropping an asset from the browser, rotation, scale, mirror, tint, shadow default /
  none / own with strength, distance, softness, layer, order), rooms (wall, floor, corners, wall
  shadow), walls (texture, corners, closed, wall shadow), doors and windows (kind, texture, width,
  state, flip), paths (texture, width, closed), water (colours, blend, shoreline). Still to do in
  P7-06: rotate and scale handles on the canvas, box selection.
- **P7-07 (2026-12-09):** clicking assets in the browser chooses them for the scatter brush
  (Ctrl/Shift+click adds); scatter tool (B) with brush, density, spacing, rotation and scale ranges,
  random mirror. While dragging, `assets.scatter` runs on a copy (`applyInvocation`, same seed), so
  the preview equals the result (e2e compares the canvas); release = one step. Shadow panel
  ("Shadows…" in the top bar): object and wall shadows of the map, each change one step. Reference
  image awaiting approval (Q-049).
- **P7-08 (2026-12-09):** `LUMENCARTA_SCENE=objects-perf`: 5,241 objects with shadows at 59.8–59.9
  fps, work 13.4–13.9 ms per frame (p99 20–22 ms): smooth on average, little headroom
  (`perf-objects.md`). Found on the way: `host.ts` did not map the new scene name from the
  environment, so the app showed the editor instead of the scene (now a list of scene names), and
  the scene's fill loop could loop forever if placing failed (now stops with a message).
- **P7-06 handles (2026-12-09):** one selected object shows a rotate handle (Shift: 15° steps) and
  four scale handles; both preview live and are one step on release. Dragging on empty space
  draws a selection box for objects (centre inside; Shift adds). Reference awaiting approval
  (Q-051).
- **P7-10 (2026-12-09, without the P7-01 sample):** objects are imported with position, rotation,
  scale, mirror and tint onto layers named like DungeonDraft's (below "Walls" for layers < 700,
  above for 700 and higher); DungeonDraft's own object images are skipped with a warning; imported
  maps start with our shadows off. Compared with DungeonDraft: objects within 0.01–1.9 levels. The
  comparison found the tint wrong (per-channel multiply): now red × tint in every channel via a
  colour matrix filter (regression test `e2e/tint.spec.ts`, ADR-0015 corrected). Mirror axis and
  tint of coloured images still wait for the maintainer's sample (warnings on import).
- **P7-09 (2026-12-09):** all new commands are MCP tools (generated from their schemas; the
  server test runs every tool's documented example and undoes it): `update_assets`,
  `replace_asset`, `scatter_assets`, `set_shadow_style`, `set_room_style`, `set_wall_style`,
  `set_portal_style`, `set_water_style`; plus `import_dungeondraft_map`. 47 tools in total.
- **Acceptance (2026-12-09):** accepted by the maintainer. Mirror axis and tint of coloured images
  (P7-01) are deferred to phase 10 (complete import); the importer warns about both. Follow-up
  request: a tool to paint floors without walls (handled before phase 8 code).
- **Follow-up: painting floor (2026-12-09, maintainer request):** element `pattern` (like
  DungeonDraft's patterns): merged areas with a floor texture, no walls. Commands `pattern.add` /
  `paint_floor` (touching floor of the same texture merges), `pattern.subtract` / `erase_floor`,
  `pattern.setStyle` / `set_floor_style`; file format 10 (identity migration). Floor tool (L) with
  the room shapes, a texture choice (built-in floors, pack tilesets and patterns) and "Erase";
  selectable and retexturable in the select tool. References awaiting approval (Q-053).
- **Fix (2026-12-09, found by the union property test):** a ring Clipper returns pinched can
  contain a loop of opposite winding; `splitPinchedRing` made it an outer ring, so its area was
  added instead of subtracted (union 28.6 px² too large). Pieces are now sorted by winding (loops
  of outer rings become holes, loops of holes become islands). Regression test
  `packages/geometry/test/pinched-loop.test.ts`; 10 further random runs green.
