# Phase 8 – Lights and baked light: implementation plan

**Plan state:** approved (maintainer, 2026-12-09) · **Phase done:** 2026-12-10
**Roadmap:** [ROADMAP.md – Phase 8](ROADMAP.md#phase-8--lights-and-baked-light)
**Measurements:** to do in P8-01 (`docs/behavior/dungeondraft-lights.md`, `foundry-lights.md`)

## Goal

Light is baked into the map image and also exported to Foundry as light sources.

## Done when (from the roadmap)

- [x] A tavern with a fireplace and windows looks the same in Foundry as in the editor, without
      double brightness. (P8-09, accepted by the maintainer 2026-12-10)
- [x] Light visibly passes through a window, but not through a closed door. (visibility test,
      `lights.png`, P8-09)

Additional exit checks derived from CLAUDE.md:

- [x] Lights of a DungeonDraft sample, imported, are placed and coloured as in DungeonDraft;
      the baked light map is compared per layer with DungeonDraft's export (or judged on
      screenshots, if the look is ours, Q-054).
- [x] The dd2vtt lights match the fields DungeonDraft writes (P8-01) and Foundry V14 imports them.
      (P8-07, P8-09)
- [x] Every new command: execute and undo tests and an MCP tool; zoomed screenshot tests.
      (`lights.png`, `light-markers.png`)

## What is known

- Every sample map has `environment: { baked_lighting: true, ambient_light: "ffffffff" }` and no
  lights; our dd2vtt export writes `lights: []`.
- CLAUDE.md: baked light is exported to Foundry as **weak vision light** by default, to avoid
  double lighting.
- Doors already have a `bakeState` (open/closed for baking, default closed); windows and secret
  doors are known per portal (phase 4).
- DungeonDraft objects have a `block_light` flag (seen in the samples).

## Measurements needed first (P8-01)

From the maintainer, one small DungeonDraft map with:

1. three or four lights of different colours, radii and intensities (one with a light texture
   from a pack, if the dialog offers it), inside a room with a **closed door** and a **window**;
2. the ambient light dimmed (for example 30 %);
3. exports: PNG at 256 px per cell **with** baked lighting, the same **without**, and the
   `.dd2vtt`.

Measured from this: light fields in the map file and in dd2vtt, falloff over the radius, how
colours add up, how ambient light scales the image, whether light passes windows and is blocked by
doors and walls, softness of shadow edges. After that, the maintainer imports the dd2vtt into
Foundry V14 and reports how its lights arrive (P8-09).

## Design (ADR-0016)

### Model (`packages/core`)

- Element `light`: position, colour, bright and dim radius (cells), intensity, falloff (from the
  measurement), optional light texture (pack), on/off for baking, on/off for export.
- Map `lighting`: ambient colour and level, baked on/off, Foundry export mode (weak vision light by
  default, or full light). File format 11 with a migration that adds the defaults (ambient white,
  baked on).
- Objects get `blocksLight` (imported from DungeonDraft's `block_light`).
- Commands: `light.add`, `light.update` (several lights, like `asset.update`), `map.setLighting`.

### Geometry (`packages/geometry`)

- **Visibility polygon** per light within its radius: a ray sweep against wall segments. Blocking:
  walls (rooms, free walls), doors by their bake state, secret doors; **windows let light
  through**; objects with `blocksLight` by their outline (optional, roadmap). Property tests: the
  polygon never crosses a blocking segment; a light in an empty map gives a full circle.

### Rendering (`packages/render`)

- **Light map:** a render texture of the map at reduced resolution in the editor, full resolution
  on export: ambient + sum of lights, each light its falloff drawn inside its visibility polygon,
  edges softened by a blur. Final image = base image × light map (multiply), optional subtle glow.
- Live preview in the editor (updated when lights, walls or doors change); full quality on export.
- Export variants: with baked light, without, day (ambient bright) and night (ambient dark).

### Export

- dd2vtt `lights` with the fields measured in P8-01; `environment.baked_lighting` and
  `ambient_light` from the map. Foundry mode: weak vision light (default) or full light.

### Desktop and MCP

- Light tool (key **I**): click to place, drag to set the radius; light panel (colour, radii,
  intensity, falloff, texture, bake/export); lighting panel (ambient, day/night, export mode); the
  select tool selects and edits lights.
- MCP: `add_light`, `update_lights`, `set_lighting` (ambient), `bake_preview` (returns the baked
  image; live mode only until phase 9).

### Import

DungeonDraft lights and ambient light; object `block_light`.

## Tasks

| ID    | Task                                                                                     | Depends on   |
| ----- | ---------------------------------------------------------------------------------------- | ------------ |
| P8-01 | Measure DungeonDraft lights, ambient, baked look and dd2vtt lights (maintainer's sample) | sample       |
| P8-02 | ADR-0016 lights and baked light                                                          | P8-01        |
| P8-03 | Core: light element, lighting, `blocksLight`; commands; format 11                        | P8-02        |
| P8-04 | Geometry: visibility polygons with property tests                                        | P8-02        |
| P8-05 | Render: light map, soft edges, multiply, live preview, export variants                   | P8-03, P8-04 |
| P8-06 | Desktop: light tool, light and lighting panels, select tool support                      | P8-05        |
| P8-07 | dd2vtt lights, Foundry export mode; MCP tools                                            | P8-03        |
| P8-08 | Import of DungeonDraft lights; comparison with DungeonDraft's export                     | P8-01, P8-05 |
| P8-09 | Acceptance in Foundry V14: tavern with fireplace and windows; maintainer                 | all          |

## Open questions for this phase

- **Q-054:** look of light – resolved: match DungeonDraft, deviate where it looks poor.
- **Q-055:** preview – resolved: quarter resolution in the editor, full on export.
- **Q-056:** objects blocking light – resolved: now.

## Out of scope

Animated lights, Foundry light animations, light from other floors (phase 11), roofs.

## Implementation notes

- **P8-04 (2026-12-09, ahead of the sample):** `visibilityPolygon(origin, radius, segments)` in
  `packages/geometry/src/visibility.ts`: angular sweep with rays to every segment end (and ±1e-5
  rad beside it) plus around the circle; nearest blocking hit. Tests: full circle without walls, a
  wall's shadow passes through its ends, a light in a closed room lights exactly the room, property
  test (300 runs, repeated 5×) that no lit point lies behind a wall. Building the blocking segments
  from walls, doors (bake state) and windows comes with the light model (P8-03).
- **P8-03 part (2026-12-09, ahead of the sample):** `lightBlockers(floor)` in core: wall pieces
  after cutting out doors and windows (secret doors keep the wall), plus doors whose bake state is
  closed; windows and doors baked open let light through; hidden layers do not block. Tested with
  the visibility polygon: light leaves through a window, not through a closed door.
- **P8-01 (2026-12-09):** light map measured with white ambient light (`dungeondraft-lights.md`):
  `lit = unlit × (ambient + Σ intensity × colour × texture)`, texture scaled to 2 × range cells,
  hard wall cut at the wall's centre line. Still missing: dd2vtt, dimmed ambient, door and window.
- **P8-02 (2026-12-09):** ADR-0016. Deviation from the design above, following the measurement:
  a light has range, intensity, colour, texture and rotation instead of bright/dim radius and a
  falloff curve; Foundry's radii are derived on export (P8-07). `blocksLight` is optional on assets
  (absent = no), so only `lighting` needs the migration.
- **P8-03 (2026-12-09):** element `light` (`packages/core/src/elements/light.ts`), map `lighting`,
  asset `blocksLight`, format 11 (`migrateTo11`), commands `light.add` (`add_light`),
  `light.update` (`update_lights`), `map.setLighting` (`set_lighting`); `asset.place` and
  `asset.update` take `blocksLight`; built-in texture `light-soft` (measured linear falloff),
  listed by `list_wall_styles` as `lights`. Imported DungeonDraft maps get the default lighting
  until P8-08. Light shadows of objects need their image outline and come with P8-05 (rendering
  knows the images). Reference `v11-example.lumencarta` approved (Q-057).
- **P8-05 part (2026-12-09):** `LightMap` (`packages/render/src/light-map.ts`): each light is a
  triangle fan over its visibility polygon (radius √2 × range, so the texture's corners are
  covered; without shadows a square), its texture mapped by position and rotation, colour ×
  intensity added (`add` blend) into a half-float render texture cleared with the ambient colour.
  A filter multiplies the finished image (map, content and grid) with it and clamps
  (`LightFilter`, placed through a hidden sprite like Pixi's displacement filter). Off when nothing
  changes the image (no baked lights, white ambient), so maps without light render as before.
  Editor: quarter resolution, at most 2048 px per side, drawn again only when lights, lighting or
  the walls, rooms and portals change. Export: per tile at full resolution; options `light`
  (false = without light) and `ambient` (day and night variants). The soft edges of the plan
  (blur) are left out: DungeonDraft cuts hard (measured). Tests: `e2e/lights.spec.ts` (model values,
  walls, closed and baked-open doors, windows, variants; screenshot `lights.png`, approved, Q-058).
- **P8-05 part 2 (2026-12-09):** objects with `blocksLight` block light by their outline:
  `maskOutline` (geometry: opaque runs per row → union → Douglas–Peucker; property test that every
  opaque pixel is inside) on the image's alpha scaled to at most 64 px (`TextureCache.alphaMask`),
  placed like the object is drawn. Not measured in DungeonDraft yet (open point in
  `dungeondraft-lights.md`). Test: `e2e/lights.spec.ts` (shadow behind a crate, gone without the
  flag).
- **P8-05 cost (2026-12-09):** visibility polygons for 50 lights against 400 wall segments take
  about 18 ms in Node; they are rebuilt only when walls, rooms, portals, light-blocking objects or
  lights change (not when painting terrain, placing other objects or moving the camera).
- **P8-06 (2026-12-09):** light tool (key I, `☀`): a click places a light with the tool panel's
  values (colour, range, intensity, texture: built-in or pack `textures/lights/…`), a drag sets
  the range; the light is shown live while dragging (the same command on a copy, light map
  included). Select tool: lights are picked by their marker (first, they are small), dragged
  (`update_lights` dx, dy), changed in the panel (`LightFields`, shared with the tool panel) and
  deleted. Light markers (`LightMarkers`, render) only with the light and select tools, above the
  lit map. Lighting panel (top bar "Lighting…", or "Ambient light…" in the light panel): bake on
  or off, ambient colour, Day and Night presets, Foundry mode. Object panel: "Blocks light".
  Export panel: "Light" (as in the map, without, day, night) when the map has light. Duplicating
  objects keeps `blocksLight`. The toolbar scrolls inside the map area when it is taller than the
  window (the 14th tool made it taller than the test window; a click on a low control scrolled the
  page). Tests: `e2e/light-tool.spec.ts`; references approved (Q-059).
- **P8-07 part (2026-12-09):** dd2vtt lights measured on DungeonDraft's own exports in the
  maintainer's map folder (`dungeondraft-lights.md`, dd2vtt section) and Foundry's side read from
  the importer's code (`foundry-lights.md`). `toDd2vtt` writes the exported lights of the visible
  layers (cells, range, intensity, `ff` + colour, shadows) and `environment` from the lighting and
  the image variant (without light → `baked_lighting: false`). Full Foundry mode: intensity × 10
  (Q-060). `export_png` and `export_dd2vtt` (MCP) and the session protocol take `light` and
  `ambient`.
- **P8-07 part 2 (2026-12-09):** `bake_preview` (MCP): session op `preview` (max size, floor,
  light, ambient); the app renders the export image small (`renderPreview`) and returns a PNG,
  which the MCP server sends as image content (the JSON keeps width and height only). Headless:
  `needs_app`. `pnpm live-check` now adds a light, sets night, checks the dd2vtt light and
  environment, and checks `bake_preview` through the real app (passed: 400×240 px, lit 363 vs
  dark 38 summed RGB). The MCP tools `add_light`, `update_lights`, `set_lighting` come from the
  commands (P8-03).
- **P8-08 (2026-12-09):** the importer reads DungeonDraft's lights (a layer "Lights" on top of
  each floor; `soft` → `light-soft`, pack textures kept, other built-in light textures replaced
  with a warning; rotation converted like objects, with a warning because it is not measured),
  the first level's environment (ambient, baked; a warning when other levels differ) and
  `block_light` of objects. `dd-compare` compares the light layer when `<name>_ohne.png` exists;
  result for `licht` in `dungeondraft-lights.md` ("Verified in Lumencarta").
- **P8-09 prepared (2026-12-09):** acceptance files made through MCP in the real app, outside the
  repository in the maintainer's `tmp/lumencarta_abnahme_phase8/`: `tavern.lumencarta` (18 × 12
  cells, wooden room, windows north and south, closed door west, fireplace and two lanterns
  inside, a blue light outside, night ambient `4d4d4d`), `tavern.dd2vtt` and `tavern.png` (140 px
  per cell, light baked, weak vision lights) and `tavern-full-light.dd2vtt` (image without light,
  full Foundry lights, for Q-060). To check in Foundry V14 (Universal Battlemap Importer): lights
  sit on the image (fireplace at the north wall), no double brightness with `tavern.dd2vtt`, light
  through the windows but not through the closed door, and how `tavern-full-light.dd2vtt` looks.
- **P8-09 (2026-12-10):** accepted by the maintainer in Foundry V14. Phase 8 done. Still open as
  optional measurements (P8-01): dimmed ambient, a `block_light` object, a rotated light.
