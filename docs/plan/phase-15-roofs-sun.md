# Phase 15 – Roofs and directional light: implementation plan

**Plan state:** approved (maintainer, 2026-12-10; Q-110 to Q-115: recommendations accepted).

## Goal

Buildings get roofs, and a map can be lit by the moon or the sun with long shadows. Roofs hide the
inside of a building in Foundry until a token goes in; the long shadows of walls, roofs and
objects are baked into the image. Both were left for later in phases 12 and 13 (Q-109).

## Done when

- [x] A village with roofed houses stands in Foundry as one scene: the roofs cover the houses and
      show the inside when a token enters, as Foundry V14 does it in its own demo.
- [x] A moonlit map has long shadows of walls, roofs and objects in one direction, the same in the
      editor, in the PNG and in Foundry.

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests, an MCP tool with a description and an example;
      screenshot tests for what changes the view (zoomed ones for small details such as a roof
      ridge or a hip line).
- [x] Tiled export gives the same image as a one-pass export (long shadows reach across tile
      edges).
- [x] Format 17 with a migration test; the reference file `v17-example.lumencarta` approved.

## What is known

- **DungeonDraft roofs** (listed from DungeonDraft 1.2.0.1's own `Dungeondraft.pck`, names only):
  a roof tool (`RoofTool`, `Roofs`, `Roof`) and a roof layer. A roof style is a folder
  `textures/roofs/<style>/` with four images: `tiles`, `edge`, `ridge` and `hip`. DungeonDraft
  brings 8 styles of its own; they belong to DungeonDraft and Lumencarta never uses them. Packs
  bring their own styles (80 images in the maintainer's collection, so about 20 styles). How
  DungeonDraft lays the four images on a roof, which roof shapes the tool offers and whether it
  shades the slopes is **not known** and is measured first (P15-01).
- **Foundry V14 roofs** (P12-01, `docs/behavior/foundry-levels.md`): the demo puts roofs into a
  level's `foreground` image (mostly transparent) and has ceiling regions (`defineSurface`,
  `placement: "top"`) over roofed rooms. Not yet measured: when Foundry hides the foreground and
  how ceiling regions and foreground work together while a token walks in (P15-02).
- **Shadows today** (ADR-0015): objects have a drop shadow with one direction, distance and
  softness for the whole map; walls have a soft gradient along their inner side. Both are
  Lumencarta's own design, not compared with DungeonDraft (`dungeondraft-shadows.md`).
- **Light today** (ADR-0016): the light map (ambient plus lights, each blocked by walls and
  objects) multiplies the content of a floor; export renders tiles with a margin.
- **DungeonDraft has no directional light.** Like the shadows, it is Lumencarta's own design,
  judged by the maintainer on screenshots.
- **Geometry:** Clipper2 (`clipper2-ts` 3.0.0) has a Minkowski sum: a wall's long shadow is the
  wall swept along the light direction.

## Design

### A. Measurement (P15-01, P15-02)

- **P15-01 DungeonDraft roofs:** the maintainer builds a small test map in DungeonDraft with one
  pack roof style. It needs a rectangle, an L shape and each roof shape the tool offers, with and
  without shading if there is such an option. The maintainer exports a PNG and keeps the
  `.dungeondraft_map`. From those Lumencarta measures:
  - how `tiles`, `edge`, `ridge` and `hip` are placed, scaled and turned;
  - how the roof shape is built (ridges and hips) and how slopes are shaded;
  - which layer roofs are on;
  - whether the PNG and dd2vtt exports contain roofs.

  Result: `docs/behavior/dungeondraft-roofs.md`.

- **P15-02 Foundry roofs:** Lumencarta writes a small test scene (`.lcscene`) with one roofed
  house in three variants:
  - foreground image only;
  - ceiling region only;
  - both, as in the demo.

  The maintainer imports it and reports when the roof hides, fades or stays, for a token outside,
  in the doorway and inside. Result: an addition to `docs/behavior/foundry-levels.md`.

### B. Roofs (P15-04 to P15-07, P15-10)

- **Model:** a `roof` element on a layer, like a room. It has:
  - `shape`: a polygon or rectangle in cells;
  - `style`: a roof style, as a pack ID plus the style folder;
  - `kind`: the roof shapes measured in P15-01;
  - `pitch`: the slope;
  - `shade`: how strong the slopes are shaded.

  Commands `roof.add`, `roof.update`, `roof.move`; deleting uses `element.delete`.

- **Geometry** (`packages/geometry`): the roof's faces (ridge, hips, slopes) from its outline.
  For a hip roof this is the straight skeleton of the polygon; it is implemented for the shapes
  DungeonDraft's tool allows (P15-01). Property tests: the faces cover the outline without gaps
  or overlaps, and every face slopes away from its eave.
- **Roof styles:** read from DungeonDraft packs (`textures/roofs/<style>/`, read-only as always)
  and from Lumencarta packs (the same folder layout). Lumencarta ships a few built-in styles of
  its own, generated like the other built-in textures (`scripts/make-builtin-textures.mjs`), so
  tests and maps without packs have roofs.
- **Render:** roofs are drawn above everything else of their floor, laid out as measured in
  P15-01. Each slope is shaded by its direction towards the sun (C), or by a fixed light from the
  upper left when the sun is off. Editor: a "Show roofs" toggle (on, see-through while the roof
  tool or a tool inside a roofed room is active), so the inside stays editable.
- **Export:**
  - PNG and dd2vtt: an option "Roofs" (default per Q-114).
  - `.lcscene`: the roofs of a floor go into that floor's `foreground` image (transparent
    elsewhere), and each roof gets the ceiling region the P15-02 measurement calls for.
    ADR-0020's scene format gets version 2 only if the change is not backward compatible.
- **Pack editor:** a "Roofs" kind: a roof style is a folder with the four images; the check names
  a missing one (P15-11).

### C. Directional light: moon and sun (P15-05, P15-08)

- **Model:** `map.lighting.sun`:
  - `enabled`;
  - `direction` (degrees, where the light comes from);
  - `elevation` (degrees above the horizon; 10° gives long shadows, 60° short ones);
  - `color`;
  - `intensity`.

  Presets "Moon" (cold, low) and "Sun" (warm, high) in the Lighting panel. Command
  `lighting.setSun`.

- **Shadow casters**, each with a height in cells; the shadow length is height ÷ tan(elevation):
  - walls: the story height;
  - roofs: the story height plus the roof's own height from its pitch;
  - objects: a height per object (Q-115).
- **Wall and roof shadows** are geometry: each wall polygon and roof outline swept along the light
  direction (Clipper2 Minkowski sum), unioned per floor. They do not depend on tiles, so tiled
  export needs no extra margin for them.
- **Object shadows** are the object's silhouette (its alpha) stretched along the light direction,
  rendered into a shadow texture. Tiled export widens its margin by the longest object shadow;
  the exit check compares tiled with one-pass.
- **Light map:** sun light = colour × intensity × (1 − shadow), added to ambient and the lights
  (ADR-0016) before the multiply, then the look (ADR-0021) as before. Where it falls: Q-112.
- **Object drop shadows** (ADR-0015) and the sun: Q-113.

### D. Desktop (P15-09)

- Roof tool (key per the free keys in the shortcut list): draw a rectangle or polygon like a room.
  A roof panel offers style, kind, pitch and shade, and a "Show roofs" toggle in the floor bar.
- Lighting panel: Sun section (on, direction dial, elevation, colour, intensity, Moon and Sun
  presets). Objects get a "Height" field in their properties (Q-115).

### E. File format, MCP, skill (P15-05, P15-12)

- Format 17: the `roof` element, `lighting.sun` and the object height. The migration from 16
  gives no roofs, the sun off and default heights. New reference file `v17-example.lumencarta`
  (needs approval).
- MCP tools come from the commands: `add_roof`, `update_roof`, `move_roof`, `set_sun`, and
  `list_roof_styles`. The skill `dungeon-design` gets a section "Roofs and moonlight".

### Notes from the implementation (P15-02, first part)

- Before the test scenes, the demo copy was read again for its ceilings
  (`docs/behavior/foundry-levels.md`, "Ceilings"): 22 of 23 ceiling regions are one per room,
  `placement: "top"` with **only `occlusion` true**, from the storey's bottom to its top. They
  block nothing; they only decide occlusion.
- The test scenes (`roof-test-A-foreground-only`, `-B-ceiling-only`, `-C-both`, in the maintainer's
  `tmp/lumencarta_abnahme_phase15/`, not in the repository) are one house of 6 × 4 cells on a 12
  × 9 map, at 100 px per cell:
  - **Content:** one door at the bottom and one light inside. The background is plain grass
    outside and planks inside, with a table and a rug. The foreground is a red tile roof 0.25
    cells larger than the house, with a ridge across the middle. All of it is drawn as plain
    areas by a throw-away script; nothing comes from a pack.
  - **The three variants:** A has the foreground only. B has the ceiling only: the house outline
    as described above, levels = the scene's one level. C has both, as in the demo.
  - **Format:** the images are PNG, so the importer now uploads PNG and WebP with their own MIME
    type.

### Notes from the implementation (P15-03, directional light)

- ADR-0023 covers the directional light only, so it can start before the roof measurements:
  format 17 holds `lighting.sun` and the object `height`. Roofs get their own ADR and format 18
  after P15-01 and P15-02 (one more format step than the plan's single format 17).
- Long shadows of walls are parallelograms of the light-blocking wall segments, computed
  directly; this is what the Minkowski sum of a segment would give.
- Windows and open doors cast no shadow, so sun or moon light falls through them. This was out of
  scope as "light through windows as a cast beam" and now comes without extra work.

### Notes from the implementation (P15-04, P15-05, P15-08, P15-09, P15-12: the light)

- **Core:**
  - `lighting.sun` and the asset `height` are optional (absent = no sun, default height), so
    format 17 needs no migration step that changes data.
  - `set_sun` has its own inverse (`map.restoreSun`, internal), like `set_look`.
  - `set_lighting` no longer takes `sun`, and its inverse names only its own three fields: the
    old inverse merged the whole previous lighting, so an optional field it did not have would
    have stayed after undo.
- **Geometry:** `longShadows` (parallelograms of the light-blocking segments; objects by their
  outline, minus their own outline). Property tests bound the area by the parallelograms. The
  slack in those tests is the Clipper rounding (1/100 px per point × perimeter), derived from
  `CLIPPER_SCALE`.
- **Render:**
  - The shadow area is drawn black into a mask, blurred by `softness`; the sun mesh adds colour
    × intensity × mask to the light map.
  - The area is only recomputed when walls, objects with a height, the sun or the story height
    change; painting terrain does not recompute it.
  - Drop shadows follow the sun through `drawnShadows` (memoised, so the element caches keep
    working). Changing the sun rebuilds the elements of the floor once.
  - The tile margin grows by 3 × softness and by the longer drop shadow.
- **Desktop:**
  - Lighting panel: a "Moon or sun" section (switch, Moon and Sun presets, direction, height
    above the horizon, strength, soft edges, colour).
  - Object panel: "Height" with a "Default" button.
- **Not yet in `pnpm live-check`:** `set_sun` runs through the same command path as `set_look`.

### Notes from the implementation (P15-11)

- **The draft:** `addRoofStyle` (`packages/ddpack`) puts the images named tiles, edge, ridge
  and hip into `textures/roofs/<name>/` under their part's name. Other files are reported, not
  added. A second style of the same name gets `<name>_2`.
- **The check:**
  - a style that lacks a part is an error, because every measured style has all four;
  - an image directly in `textures/roofs/` or a stray image in a style folder is a warning.
- **Pack editor:**
  - **Roof styles view:** "Roof styles" in the kind list. "+ Roof style…" takes the images
    directly in the chosen folder; subfolders are ignored. A folder dropped in this view becomes
    a style too.
  - **Grid and details:** the grid labels roof images "style / part". The details panel names
    the style and its missing parts.
  - **Moving:** roof parts cannot be moved to another kind.
- **MCP and skill:** `add_pack_roof` takes a folder and/or files and a name; the skill
  `make-a-pack` explains it.

### Change of plan (2026-12-10): Lumencarta's own roofs

- The maintainer chose Lumencarta's own roof layout over DungeonDraft's (Q-110 changed to (b)).
  P15-01 is dropped. The roof look is our design, judged on screenshots.
- What stays measured and used:
  - the pack format of roof styles: a folder with tiles, edge, ridge and hip;
  - the template's hint that `tiles` has an up and a down;
  - Foundry's ceilings (P15-02).
- The shapes are decided anew in Q-118.

### Notes from the implementation (P15-04, roof geometry)

- **`straightSkeleton`** (`packages/geometry`) is event driven: edge and split events, all next
  events computed again after each one. Opposite parallel wavefronts close along their overlap
  at once. That is the ridge of a rectangle, or of an L with arms of equal width.
- **Property tests:**
  - every node's height equals its distance to each of its faces' eave lines;
  - the faces add up to the outline and cover it;
  - the inputs are 500 grid outlines grown cell by cell (the test asserts over 400 real shapes
    with on average more than 6 corners) and 300 star-shaped outlines.
  - A first generator of random cells gave only rectangles; the counter in the test now guards
    against that.
- **`roofGeometry`:**
  - hip roofs for any simple outline, gable roofs for rectangles (ridge along the longer side);
  - lines between faces are sorted into ridges, hips and valleys: in a face's region next to the
    line, its own plane is the lower one when the line is convex.

### Notes from the implementation (P15-05 to P15-09, P15-12: roofs in the editor)

- **Core:**
  - `roof` element and `roof.add` / `roof.update` / `roof.move`;
  - every command checks that a roof fits its (grown) outline, and gable roofs need a rectangle;
  - format 18;
  - a pack style is stored with the paths of its four parts (ADR-0024: the core does not read
    packs).
- **Built-in styles:** red tiles, slate and thatch. The four images per style are generated by
  `make-builtin-textures.mjs`; the existing textures are unchanged.
- **Render (`RoofView`):**
  - roofs are drawn above the lit map, graded by their own instance of the look filter;
  - tiles run downhill and are shortened by cos(pitch);
  - edge strips are clipped to their face, and ridge and hip strips to the outline;
  - faces are lit by ambient plus moon or sun times their tilt.
  - Maps without roofs render exactly as before: no reference image changed.
- **Shadows:** a roof casts from its eaves at the story height and from its faces at their
  heights (sloped segments), and the ground under it is covered (`longShadows` got sloped
  segments and covered areas).
- **Export:** a `roofs` option ('none' by default, 'with', 'only' for a Foundry foreground). The
  export panel and the `.lcscene` follow in P15-10.
- **Desktop:**
  - Roof tool (key Q): shapes like rooms, hip or gable, style (built-in and complete pack
    styles), pitch.
  - "Roofs" toggle (roof and select tools): outlines only, so the inside can be picked.
  - The select tool picks roofs first; the roof panel holds form, style, pitch, overhang and
    shading.
- **E2E test pitfall:** the first roof tool test dragged under the tool bar, which grows with the
  roof options. `document.elementFromPoint` showed it; the test scene now lies further right.

### Notes from the implementation (P15-10)

- **PNG, WebP and dd2vtt:** the `roofs` option of the export request, the session protocol and
  the MCP export tools; off by default (Q-114). The export panel shows "Draw the roofs" only for
  maps with roofs, so the panel's reference image is unchanged.
- **`.lcscene`:**
  - every floor with roofs gets `levels/<n>-roofs.webp`, its roofs alone on a transparent image,
    as the level's `foreground`;
  - every roof gets a ceiling region as in the demo: placement `top`, occlusion only, the roof's
    outline as drawn (the building, not the eaves), from the floor's bottom to its top, all
    levels;
  - the level's own image has no roofs. The E2E test checks that it equals the PNG without roofs
    pixel for pixel.
- **Still open:** whether Foundry hides the foreground over a ceiling while a token is inside is
  P15-02, and the acceptance (P15-13) shows it.
- **Found on the way:** the roof layer carried the look's grading filter even when it was empty,
  which costs a full-map filter pass per frame. A mood test that has a look ran into its time
  limit under load. The filter is now set only when the floor has roofs.

### Notes from the acceptance (P15-13, 2026-12-11)

- **Acceptance:** the maintainer accepted the roofed, moonlit village in the editor and in
  Foundry. It also answers P15-02: Foundry hides a level's foreground (the roofs) over a ceiling
  region while a token is inside.
- **Exit checks:**
  - The zoomed roof test (`roofs-zoom.png`, Q-120) and the tiled roof export test were added for
    the exit checks.
  - The tiled test found up to 38 levels of difference along one edge of a round roof. Its
    corners have irrational coordinates, and x · scale + tile offset rounds differently in
    32-bit floats per tile, so pixels on the edge fell to the neighbouring face.
  - The export now draws roofs in output pixels, rounded to 1/16; the result is exact.
  - The editor does not round: a rounded vertex moves the texture's sampling, which changed the
    approved images by sampling noise without a visible difference.
- **Format:** formats 17 and 18 both have migration tests and approved references.

## Tasks

| ID     | Task                                                                             | Depends on   |
| ------ | -------------------------------------------------------------------------------- | ------------ |
| P15-01 | Measure DungeonDraft roofs (test map by the maintainer)                          | approval     |
| P15-02 | Measure Foundry V14 roofs: test scene with three variants (maintainer reports)   | approval     |
| P15-03 | ADR-0023: roofs, directional light, format 17                                    | P15-01, -02  |
| P15-04 | Geometry: roof faces from the outline; shadow sweep (Minkowski)                  | P15-01       |
| P15-05 | Core: `roof` element and commands, `lighting.sun`, object height, format 17      | P15-03       |
| P15-06 | ddpack: roof styles from DungeonDraft and Lumencarta packs; built-in roof styles | P15-01       |
| P15-07 | Render: roofs with slope shading                                                 | P15-04 to 06 |
| P15-08 | Render: sun light and long shadows in the light map; tile margin                 | P15-04, -05  |
| P15-09 | Desktop: roof tool and panel, "Show roofs", Sun section, object height           | P15-07, -08  |
| P15-10 | Export: roofs in PNG and dd2vtt; `.lcscene` foreground and ceiling regions       | P15-02, -07  |
| P15-11 | Pack editor: the "Roofs" kind                                                    | P15-06       |
| P15-12 | MCP tools and the skill section                                                  | P15-05       |
| P15-13 | Acceptance: a roofed, moonlit village in the editor and in Foundry (maintainer)  | all          |

Order: P15-01 and P15-02 first. The sun (P15-05 sun part, P15-08) needs neither measurement and
can start once the plan and Q-112, Q-113 and Q-115 are decided.

## Questions

- Q-110: roofs from pack styles laid out exactly as DungeonDraft does (recommended: the styles are
  drawn for that layout), or a layout of Lumencarta's own.
- Q-111: roof shapes: the ones DungeonDraft's tool offers, measured in P15-01 (recommended), or
  hip roofs only for a start.
- Q-112: where the sun shines: everywhere that no wall, roof or object shades (recommended; a
  roofed house is dark inside because its roof shades it, a ruin without a roof is lit), or only
  outside rooms.
- Q-113: object drop shadows while the sun is on: they follow the sun's direction and take their
  length from it (recommended), or they stay independent.
- Q-114: roofs in PNG and dd2vtt: off by default, because players need to see inside
  (recommended), or on. The `.lcscene` always has them, in the foreground image.
- Q-115: object height for long shadows: one default per kind of object (from the pack folder:
  trees tall, furniture low) plus an override per object (recommended), or one height for the
  whole map.

## Out of scope

- Posts at wall corners (a phase 10 UI item, Q-109).
- Roofs over several floors or with dormers, unless DungeonDraft's tool has them (P15-01).
- Moving sun (time of day), animated shadows; Foundry does day and night at play time.
- Light through windows as a cast beam.
