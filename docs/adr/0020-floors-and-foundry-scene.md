# ADR-0020: Floors, the scene package and the Foundry module

- **Status:** Accepted
- **Date:** 2026-12-10
- **Phase:** 12

## Context

Phase 12 brings buildings with several floors to Foundry VTT V14 as one scene with levels. The
model (story height, connections, openings), the editor and the rendering are done (P12-03 to
P12-05). How Foundry V14 stores levels is measured from its official demo "Restored Keep"
(`docs/behavior/foundry-levels.md`, P12-01): levels with an elevation range and their own
background and foreground images; walls, lights and tiles with `levels`; stairs as regions with a
`changeLevel` behavior; floors as `defineSurface` regions whose polygon leaves out where one sees
down. dd2vtt has no levels, and Foundry's dd2vtt importer makes one scene per file, so Lumencarta
writes its own package and ships its own Foundry module (Q-082). Light is baked per floor (Q-083).

## Decision

1. **The scene package** is one `.lcscene` file: a zip of stored files, written like a pack
   (ADR-0018, ADR-0022): `scene.json` first, then one image per floor, `levels/<n>.webp`
   (0 = lowest floor).
2. **`scene.json`** holds Foundry V14 scene creation data, so the module only replaces image paths
   and creates documents: `{format: "lumencarta-scene", formatVersion: 1, lumencarta, scene}` where
   `scene` has `name`, `width`, `height`, `padding: 0`, `grid` (`size` = pixels per grid of the
   export, `distance` and `units` from the export options, default 5 ft), `levels` (embedded level
   data), `initialLevel`, `walls`, `lights`, `regions`, `tokenVision`. `environment` switches global illumination on at any darkness (since 2026-12-13, Q-173: the light is in the images; before, Foundry's defaults stayed). Field names and values follow the measurement; IDs are 16 characters
   `[A-Za-z0-9]`, derived deterministically from the map's element IDs, so the same map gives the
   same file.
3. **Levels:** one per floor, bottom to top. Floor _i_ has `elevation: {bottom: i × h, top: (i + 1)
× h}` with _h_ = story height in cells × grid distance (default 4 × 5 ft = 20 ft, Q-081); the
   top floor keeps its top. `background.src` is its image, `foreground.src` null (roofs are not
   part of phase 12), `visibility.levels` all other levels, `textures` as measured (`fit: "fill"`).
   `initialLevel` is the lowest floor that has rooms, else floor 0.
4. **Images:** each floor is rendered alone, at the export's pixels per grid, light baked for that
   floor only, without the grid (Foundry draws it). The lowest floor is opaque, as today. Every
   floor above is transparent wherever it has no content and in its openings, so the floors below
   show through in Foundry as in the measured demo. WebP with alpha.
5. **Walls, doors, windows, lights** of a floor come from the same functions as the dd2vtt export
   (`packages/export`), given that floor's level ID in `levels`. Doors become `door: 1` with their
   state (`ds`), secret doors `door: 2`. Windows, which dd2vtt can only write as doors, become walls
   that block movement but not sight and light (`move: 20, sight: 0, light: 0, sound: 10`); the
   sense values (0 none, 10 limited, 20 normal) are Foundry's wall restriction types, checked in
   the acceptance (P12-09). Lights keep the dd2vtt conversion (weak vision light by default) and get
   their floor's level and `elevation` = the floor's bottom.
6. **Connections** (stairs, ladders, trapdoors) become one region each: the connection's rectangle,
   `levels` = both floors, `elevation` from the lower floor's bottom to the upper floor's bottom
   plus one grid unit (`topInclusive: false`), as the demo's ladders, and one behavior `{type:
"changeLevel", system: {movementActions: ["climb"]}}`. A connection whose target floor no longer
   exists is left out, with a warning in the export report.
7. **Floors:** every floor above the lowest gets one region with a `defineSurface` behavior
   (`placement: "bottom"`, light, move, sight, sound, occlusion and exposure true), elevation bottom
   = top = the floor's bottom, `levels` all levels, and as shapes the floor's area – the union of
   its rooms and painted floors – without its openings (polygons; holes as `hole: true` shapes where
   the area has them).
   **Ceilings** (since 2026-12-13, Q-174): every floor with another above it also gets one region with a
   `defineSurface` behavior (`placement: "top"`, occlusion only), from its bottom to its top, over its
   rooms and painted floors and over all that the floors above draw, openings included. Upper levels
   fade only while a token is under a surface, and the floor surfaces leave out the openings. A floor
   with terrain draws the whole map, so its surface is the whole map (Q-177). Paths count as floor. The
   ceiling below also covers objects, free walls, water and stairs with their shadows, which are no
   floor to stand on (Q-180). Floor surfaces and ceilings are split into one region per house, since
   Foundry fades a region as a whole; loose things share one (Q-182).
8. **Built by a pure function** `toFoundryScene(map, options)` in `packages/export` (scene.json data
   and the list of images to render); the app renders the images (like the PNG export) and writes
   the package with the pack writer. MCP `export_foundry_scene` uses the same path (the hidden app
   renders, ADR-0017).
9. _(Since 2026-12-12 its own project, https://github.com/MrTheBino/lumencarta-importer; the interface between the two is
   [docs/scene-format.md](../scene-format.md).)_ **The module** `lumencarta-importer` (Foundry V14, plain JavaScript, no build step):
   "Import Lumencarta scene" in the Scenes directory; it reads the package with a small stored-zip
   reader, uploads the images to `lumencarta/<scene-id>/` in the user's data (FilePicker), replaces
   the image paths and creates the scene with its embedded documents in one `Scene.create` call
   (`keepId` for the scene's new ID, which is also its image folder; the embedded documents keep
   their IDs by Foundry's default). Tested with a fake Foundry API in vitest (which documents and files it creates);
   for real in P12-09.

## Consequences

- One file per building; the module is required to import it (installed by hand from a release zip
  for now; publishing waits with the installers).
- The export uses the measured structure only; what the demo does not show (tokens on levels) is not
  written.
- Roofs (foreground images, ceilings), several story heights in one map and light between floors
  stay out of phase 12.
