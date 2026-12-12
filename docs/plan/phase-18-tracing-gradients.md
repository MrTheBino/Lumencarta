# Phase 18 – Tracing image, gradients, terrain colours (version 0.18): implementation plan

**Plan state:** approved (maintainer, 2026-12-12; Q-152 and Q-160 to Q-163 decided).

## Goal

Rebuilding a map from a picture becomes easy, for the maintainer and for Claude. Scattered objects
keep off paths and buildings. Terrain can be recoloured like everything else, and images can take
whole colour gradients. In this order, by how much it helps when building maps:

1. **Tracing image:** a picture under or over the map, scaled to the grid, to draw after.
2. **Keeping areas free when scattering** (Q-152).
3. **Colours of terrain textures.**
4. **Colour gradients** by brightness, with import and export.

## Done when

- [x] A picture of a map can be laid into a map and fitted to its grid with two clicks; walls drawn
      over it line up with the picture.
- [x] Claude can set a tracing image and see it over its own map in a preview.
- [x] A meadow can be scattered around a path, a pond and a house, by hand and through MCP, without
      an object on any of them.
- [x] The grass of a terrain can be turned brown, by hand and through MCP, also with a pack texture
      that is mostly transparent.
- [x] A gradient can be applied to an object, a wall, a path and a floor, saved, exported to a file
      and imported again.

Additional exit checks derived from CLAUDE.md:

- [x] Every new command and parameter: execute and undo tests, MCP description and example;
      screenshot tests for what changes the view, zoomed in for small details.
- [x] Tiled export gives the same image as a one-pass export.
- [x] Maps of format 21 look the same, apart from see-through terrain textures, which the app drew too
      dark before (see below).
- [x] Painting terrain with coloured slots is not slower than before (`perf-terrain-brush.md`).
- [x] New reference images and files approved.

## What is known

**Checked in the code:**

- `SurfaceColor` and recoloured copies of textures (ADR-0027) exist since phase 17. Gradients fit in
  there: one more step in `recolorPixels`, for the editor and every export at once.
- **Terrain needs its own way.** Its textures are loaded with their stored colours, without
  multiplying them by alpha, because pack textures are often mostly transparent
  (`dungeondraft-terrain.md`). Recoloured copies go through a 2D canvas, which does multiply by
  alpha: fully transparent pixels lose their colour there, nearly transparent ones most of its
  precision.
- The terrain shader mixes up to 8 slots; brush strokes upload only the changed rows.
- `assets.scatter` stops after 30 tries per object and says nothing when it places fewer than asked.
  It knows one region and no exceptions.
- The editor draws the map in this order: background, floor below, content, grid, all lit and
  graded; then roofs, outlines, markers and tool previews.
- `render_preview` shows the map as it will be exported.
- A map file names pack images by pack ID and path. It knows no other files so far.

**From practice (2026-12-12):** the map "Mound Exterior" was rebuilt from a picture of 4945 × 6563
pixels. Claude measured the scale by hand, typed coordinates read off the picture and compared the
two images by eye. Its own loop for keeping plants off the paths never ended (Q-152).

**Not known:** how to read the colours of nearly transparent pixels exactly in WebKitGTK
(P18-06), and how much graphics memory large tracing images need (P18-01).

**Licences:** the ideas for gradients and the tracing image come from DungeonDraft mods without a
licence. Nothing of their code is used.

## Design

### A. Tracing image (P18-01 to P18-04)

- **Model:** an optional `tracing` on each **floor**, because a building has one picture per floor:
  - `path`: the image file (PNG, WebP or JPEG), see Q-160;
  - `x`, `y`, `width`: place and width in cells; the height follows from the image;
  - `opacity` 0–1, `visible`, and `place`: `under` the map or `over` it.
- **Commands:** `floor.setTracing` (set, change, remove) with undo.
- **Drawing:** outside the light and the look, so a dark map does not hide it. `under` lies on the
  background and shows where nothing is drawn yet; `over` lies on the whole map and is meant for
  comparing.
- **Fit to the grid:** the user clicks two points in the picture and says how many cells lie between
  them; the width follows. A second button moves the picture so that a clicked point lies on the
  nearest grid corner. The calculation is a pure function in `core`.
- **Large pictures** are shown at a reduced size, at most 4096 pixels on the longer side (measured
  in P18-01).
- **Missing file:** the map opens as usual, the panel says which file is missing and offers to
  choose it again. Nothing is lost.
- **Export:** off by default, see Q-161.
- **UI:** Map → Tracing image…, a panel with choose, fit, opacity, under or over, show and remove.
- **MCP:**
  - `set_tracing_image` with the same values;
  - `render_preview` gets `tracing`: `over` (the picture over the map at its opacity) or `only` (the
    picture alone, same region and size). Claude can then compare the same part of both.

### B. Keeping areas free when scattering (P18-05)

`assets.scatter` gets an optional `avoid`:

- `elements`: IDs of paths, walls, rooms, painted floors, water, roofs or objects, each kept free by
  its own shape (a path by its curve and width);
- `shapes`: as in `add_room`;
- `lines`: points with a distance;
- `distance`: how far to stay away from all of these, in cells, default 0.

Further rules:

- Without `avoid`, the same seed gives the same objects as today.
- If fewer objects fit than the density asks for, the result says how many (`notes`).
- Objects are kept free as decided in Q-162.
- In the editor, the scatter tool gets "Keep off paths, water and buildings" and "Keep off
  objects", with one distance.
- The skill `dungeon-design` then recommends this instead of loops in scripts.

### C. Colours of terrain textures (P18-06, P18-07)

- **Model:** an optional `color` per slot, the same `SurfaceColor` as elsewhere.
  `terrain.setSlot` gets `color`, and its texture becomes optional.
- **P18-06 measures two ways** and picks one; the result goes into ADR-0027 as an addition:
  - reading the stored colours through WebGL instead of the canvas, then recoloured copies as for
    every other texture;
  - colours as uniforms in the terrain shader, worked out per pixel.
- The first is preferred, because one implementation of the colours stays enough. Either way a test
  compares the result with `recolorPixels`, also for pixels with alpha 0.
- **UI:** "Colours" under the slots in the terrain panel, with the fields of phase 17.

### D. Colour gradients (P18-08, P18-09)

- **Model:** `SurfaceColor` gets an optional `gradient`: 2 to 8 stops, each with a position 0–1 and a
  colour. Dark pixels take the colour at 0, bright ones the colour at 1. Alpha stays as it is.
- A gradient and a tint exclude each other; `adjust` works before both.
- On a colourable image the gradient takes only the colourable part, like a tint.
- **Brightness** of a colourable pixel is its red channel, as for a tint; of any other pixel how
  bright it looks (Rec. 709, as `saturation` uses it).
- **Saved gradients** belong to the user, not to a map (Q-163). The map stores the stops
  themselves, so it looks the same on every computer.
- **File:** `.lcgradients`, JSON with a format version, a name and one or more gradients. Broken
  files give a clear message.
- **UI:** in the colour section a choice between tint and gradient: a bar with stops to drag, add
  and remove, and a list of saved ones. A few built-in gradients of our own (rust, moss, ice, gold,
  night) show what it is for.
- **MCP:** part of `color` (and of the colour fields of objects), so no new tool.

### E. File format, MCP, skill

- One format step for the whole phase, v22: `tracing` on floors, `color` per terrain slot,
  `gradient` in colours. Every field is optional; the migration changes no data.
- A tracing image never goes into the Foundry scene or the dd2vtt file as data, only into the image
  when chosen.
- The plugin API's types gain only optional fields.
- The skill `adventure-to-map` gets a section "From a picture": set the tracing image, fit it, build,
  compare region by region.

## Tasks

| ID     | Task                                                                      | Depends on |
| ------ | ------------------------------------------------------------------------- | ---------- |
| P18-01 | ADR-0028 tracing image; measure memory and loading of large pictures      | approval   |
| P18-02 | Core: `floor.setTracing`, fitting to the grid                             | P18-01     |
| P18-03 | Render and desktop: drawing, panel, two-click fit, missing file, export   | P18-02     |
| P18-04 | MCP: `set_tracing_image`, `tracing` in previews                           | P18-03     |
| P18-05 | `avoid` for scattering: command, MCP, scatter tool                        | Q-152      |
| P18-06 | Measure exact colours of transparent terrain images; addition to ADR-0027 | approval   |
| P18-07 | Terrain slot colours: core, render, panel                                 | P18-06     |
| P18-08 | Gradients: core, `recolorPixels`, editor of stops                         | approval   |
| P18-09 | Saved gradients, built-in ones, import and export                         | P18-08     |
| P18-10 | Format 22, skills, website guide                                          | all above  |
| P18-11 | Acceptance: the maintainer rebuilds a map from a picture; release 0.18    | all        |

**Order:** as listed. P18-05 does not depend on the rest and can be done first or in between. If the
phase gets too long, the gradients (P18-08, P18-09) move to 0.19: the colours of phase 17 already
cover much of what they do.

## Tests

- **Unit and property tests:** fitting (two points end exactly the given number of cells apart);
  scattering (no object inside an avoided area, for random shapes and distances; same seed, same
  result); gradients (exact at the stops, monotone between two of them, greys of a two-stop
  gradient); every command with execute and exact undo; gradient files, also corrupt ones.
- **Pixels in the browser:** a terrain texture with alpha 0 and alpha 48 keeps its exact colours; a
  coloured slot equals `recolorPixels`.
- **Screenshots:** tracing image under and over a map; a meadow around a path, a pond and a house;
  terrain with two coloured slots; gradients on each kind; the new panels.
- **Fixtures** are made by the tests themselves. No picture from a purchased adventure goes into the
  repository.

## Out of scope

- Recognising walls or rooms in a picture automatically
- Turning or distorting the tracing image (photographs taken at an angle)
- Rotating, mirroring or see-through terrain textures
- Reading gradient files of the DungeonDraft mod

## Risks

| Risk                                                          | Mitigation                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------- |
| Large pictures fill the graphics memory                       | Measured first; shown at a reduced size                       |
| A map file points to a picture that is not there              | The map works without it; clear message, choose again         |
| Somebody exports a purchased picture with the map by accident | Off by default (Q-161)                                        |
| Coloured terrain looks different in the editor and the export | One implementation, compared pixel by pixel                   |
| `avoid` makes scattering slow on full maps                    | Areas joined once, before placing; the limit of 2,000 objects |

## Found while building

- **Terrain was drawn too dark in the app** (P18-06): WebKitGTK multiplies colours by alpha while
  loading, whatever it is told. Fixed for every terrain texture, coloured or not; against
  DungeonDraft's export the mean difference fell from 3.17 to 0.59 levels
  (`docs/behavior/dungeondraft-terrain.md`). Existing maps with such textures look a little brighter in
  the app than before, as DungeonDraft draws them. `pnpm live-check` guards it, because the browser
  tests run in Chromium, which never had the fault.
- `avoid` also takes `kinds` (every path, every room, …), not only IDs: shorter for Claude, and the
  scatter tool needs it. `wall` includes the walls of rooms, so rubble inside a room keeps off its
  walls alone; the tool does that by itself when a stroke starts inside a room.
- With `avoid` the density counts for the free part of the region, and the scattered objects keep off
  with their whole image, not only with their centre.
- While a tracing image lies under a floor, the faint floor below is not shown: its veil would cover
  the picture.
- Pictures on `\\server` paths are refused, because a map from somebody else could otherwise make
  Windows sign in to a foreign computer.
- The sliders of the scatter panel stood out over its right edge; fixed.
