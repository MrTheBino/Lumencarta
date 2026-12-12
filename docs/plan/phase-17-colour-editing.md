# Phase 17 – Colours and faster editing (version 0.17): implementation plan

**Plan state:** approved (maintainer, 2026-12-12; Q-153 to Q-157: recommendations accepted). The
maintainer accepts the finished phase as a whole at the end.

## Goal

Building a map by hand becomes faster, and pack images can be recoloured. The ideas come from two
DungeonDraft mods the maintainer uses (Colour and Modify Things 1.5.2, EssentialUtils 1.3.5):

1. **Colours:** colourable objects take a colour only where the pack means it. Objects, walls,
   paths, floors and doors can be tinted and changed in hue, saturation, brightness and contrast.
2. **Selection tools:** several elements of any kind, a picker, "select similar", align and
   distribute.
3. **Paths:** reverse, mirror and shift the texture, pointed ends, adjustable smoothness.
4. **Painted floors** with soft edges.

## Done when

- [x] A bed with a red blanket becomes a bed with a blue blanket and wooden posts, in the editor
      and in the PNG.
- [x] Objects, walls, paths, floors and doors can be tinted and changed in hue, saturation,
      brightness and contrast, by hand and through MCP.
- [x] By hand: pick an element and go on drawing with its settings; select everything that looks
      alike; align and distribute objects and lights. Each change is one undo step.
- [x] A path can be reversed, its texture mirrored and shifted, its ends pointed and its curve made
      tighter.
- [x] A painted floor fades out at its edge over a chosen width.

Additional exit checks derived from CLAUDE.md:

- [x] Every new command and parameter: execute and undo tests, MCP description and example;
      screenshot tests for what changes the view, zoomed in for small details.
- [x] Tiled export gives the same image as a one-pass export.
- [x] A map of the previous format looks the same, except for the objects of Q-153.
- [x] The scene with 5,000 objects is not slower than before, measured with and without colours.
- [x] New reference images and files approved.

## What is known

**Checked in the code:**

- `tint` exists only on objects. It draws the **whole** image as red channel × colour
  (`tintFilter` in `packages/render/src/floor-content.ts`), with one filter per object.
- `duplicateSelection` (`apps/desktop/src/editor/controller.ts`) does not copy `opacity` and
  `height`, so a see-through object becomes an opaque copy.
- The selection box and Shift take objects only. Panels for other kinds change only the first
  selected element.
- Paths already have a width, soft sides and a fade length of their own per end.
- Objects are placed by dragging them from the asset browser; there is no tool that places one
  object after another.
- `P` is the path tool. `J`, `Y` and `Z` are free.

**Measured in the maintainer's packs (2026-12-12, random samples of up to 40 images per pack):**

- Of 1,451 objects tagged "Colorable", 617 (43 %) are mixed: a red part and other colours. Today's
  tint recolours all of it.
- A pixel is colourable when green and blue are nearly equal (`red_tolerance`) and red is clearly
  stronger (`min_redness`), with `min_saturation` as a third limit. The values come from
  `custom_color_overrides` in `pack.json` (10 of 51 packs have them switched on), otherwise 0.04,
  0.1 and 0. The colour mod uses this rule. On 1,423 samples it missed more than 5 % of the red
  part in 2 images.
- On 484 objects **without** the tag, 143 have more than 1 % of pixels that fit the rule, brown
  wood for example. So the rule may only be used for images the pack marks as colourable.

**Not known:** whether every pack tags its colourable images (P17-01), and what recolouring costs
in memory and time (P17-02).

**Licences:** EssentialUtils is MIT. The colour mod has no licence, so none of its code, shaders or
icons is copied. Lumencarta implements the behaviour itself.

## Design

### A. Bug fixes first (P17-01, P17-03)

- **Duplicate** copies every field of an object. The test compares the copy with the original
  field by field, so a field added later cannot be forgotten.
- **Colourable part:** `packages/ddpack` reads `custom_color_overrides` and says for each image
  whether it is colourable, and with which values. P17-01 checks how far the tag "Colorable"
  reaches in the collection and whether names and folders are needed as well. The result goes to
  `docs/behavior/dungeondraft-objects.md`.
- `tint` then colours only that part (Q-153). Images that are not marked keep today's look.

### B. Colours (P17-02, P17-04, P17-05)

- **Model:** one shared, optional group of fields for every kind that shows a texture:
  - `tint`: `rrggbb` or absent;
  - `tintMode`: `recolor` (grey × colour, as objects do today) or `multiply` (the image's own
    colours stay visible), see Q-154;
  - `adjust`: `hue` (−180 to 180°), `saturation`, `brightness` and `contrast` (−1 to 1 each,
    0 = unchanged).

  Absent means unchanged. Rooms hold one group for the wall and one for the floor.

- **Order:** adjust first, then tint. On a colourable image `tint` changes the colourable part and
  `adjust` the rest, so a blanket keeps exactly the chosen colour.
- **Rendering:** the texture cache makes one recoloured copy per image and setting, and everything
  that draws textures uses it: sprites, wall and path meshes, floor fills, posts. This replaces
  the filter per object. Editor and export share the cache, so they cannot differ. Copies that
  nobody uses any more are released. While a slider is dragged, only the preview changes; letting
  go makes one undo step.
- **P17-02 decides this with a measurement:** time and memory for 5,000 objects with 1, 20 and 200
  different colour settings, against today's filters. If memory is the problem, the fallback is a
  shader that takes the settings as uniforms. The decision goes into ADR-0027.
- **Merging:** floors and rooms merge today when they touch. Painted floors merge only if texture,
  colours and edge are equal. For rooms, the part keeps its own floor and colours, as it keeps its
  floor today.
- **Commands:** the fields are added to `asset.place`, `asset.update`, `room.setStyle`,
  `wall.setStyle`, `portal.setStyle`, `path.draw`, `path.update`, `pattern.add` and
  `pattern.setStyle`.
- **UI:** one "Colour" section in the selection panel for all kinds, with a reset button.

### C. Selection tools (P17-06 to P17-09)

- **Several elements of any kind:** Shift and the selection box take every kind. An element counts
  as inside the box when its centre is (objects, lights, doors) or when all its points are.
  Locked and hidden layers stay out. With elements of one kind selected, the panel changes all of
  them in one undo step; with mixed kinds it offers move, align and delete.
- **Command `elements.move`** (MCP `move_elements`): a list of IDs, each with its own `dx` and
  `dy`, in one undo step. Doors and windows stay anchored in their wall and move with it. Dragging
  a mixed selection uses it.
- **Align and distribute:** left, centre, right, top, middle, bottom, and equal spacing
  horizontally and vertically, for objects and lights. The offsets are a pure function in `core`
  over the bounding boxes, so edges of rotated objects are exact. The result is one
  `elements.move`. What the others align to: Q-157.
  - MCP: `align_elements`. It needs image sizes, which `core` does not know; `packages/ddpack`
    gets a function that reads them from the image header, so it works without the app.
- **Select similar:** a button and a menu entry, for everything on the current floor that looks
  like the selection (Q-156). Compared are:
  - objects: image and colours;
  - doors and windows: texture and kind;
  - walls, paths and painted floors: texture and colours;
  - rooms: wall and floor texture and colours;
  - lights: texture, colour, intensity and range;
  - roofs: style and form.
- **Picker** (`J`, Q-155): a click takes the element's settings over and switches to its tool.
  - Walls, rooms, paths, floors, doors, lights, water and roofs: texture, colours and the tool's
    other settings.
  - Objects: the copy hangs on the pointer with rotation, scale, colours, opacity and shadow. Each
    click places one, Escape ends it.
  - It picks what the select tool would select at that point, so both always agree.

### D. Paths (P17-10)

- `path.update` gets `reverse: true`: turns the point order round, together with fades and pointed
  ends. A cliff then faces the other way.
- New optional fields:
  - `flip`: the texture mirrored across the path;
  - `offset` (0 to 1): where in the texture the path starts; the panel has a button for a random
    value;
  - `taperStart`, `taperEnd`: the length over which the width grows from or shrinks to a point;
  - `smoothness` (0 to 1): 1 is today's curve, 0 gives straight pieces with corners.
- The curve stays a pure function in `packages/geometry`. Property tests: smoothness 1 gives
  exactly today's curve, every curve starts and ends at the path's end points, and reversing twice
  gives the same path.

### E. Painted floors with soft edges (P17-11)

- New optional field `edge` on painted floors:
  - `width` in cells, 0 to 5;
  - `smoothness`: how round the fade runs at corners;
  - `invert`: solid at the edge, see-through in the middle.
- The fade runs **inwards**, so the floor never covers more than its shape. Holes fade as well.
- The distance to the edge comes from the geometry package, as for water today, and becomes a mask
  over the texture. It does not depend on export tiles.
- A plain colour instead of the texture becomes a built-in white floor texture plus `tint`, so it
  needs no field of its own.

### F. File format, MCP, skill

- One format step per finished part, as in earlier phases: v21 paths, v22 floor edges, v23
  colours. Every new field is optional, so the migrations change no data. Each gets a migration
  test and a reference file (needs approval).
- dd2vtt and the Foundry scene do not change: colours and edges are part of the image.
- The plugin API's element types gain only optional fields, so its version stays compatible.
- The skill `dungeon-design` gets a short section on colours, soft floor edges and aligning, and
  its hint about red mask objects is corrected.

## Tasks

| ID     | Task                                                                         | Depends on     |
| ------ | ---------------------------------------------------------------------------- | -------------- |
| P17-01 | ddpack: colourable images and their limits; check the tags in the collection | approval       |
| P17-02 | Measure recoloured texture copies against filters; ADR-0027                  | P17-01         |
| P17-03 | Fixes: duplicate copies every field; tint only on the colourable part        | P17-01, P17-02 |
| P17-04 | Core: tint, tint mode and adjust for all kinds, format step                  | P17-02         |
| P17-05 | Render and desktop: colours on walls, paths, floors, doors; "Colour" section | P17-03, P17-04 |
| P17-06 | Selection of any kind; `elements.move`; panels change several elements       | approval       |
| P17-07 | Align and distribute, MCP `align_elements`                                   | P17-06         |
| P17-08 | Select similar                                                               | P17-06         |
| P17-09 | Picker, placing copies of an object                                          | P17-06         |
| P17-10 | Paths: reverse, flip, offset, pointed ends, smoothness, format step          | approval       |
| P17-11 | Painted floors with soft edges, format step                                  | approval       |
| P17-12 | Skill, shortcut overview, website guide                                      | all above      |
| P17-13 | Acceptance: the maintainer builds a map with it; release 0.17                | all            |

**Suggested order:** P17-01 to P17-03 (the wrong colours are the most visible problem), P17-06 to
P17-09, P17-10, P17-11, then P17-04 and P17-05. The duplicate fix in P17-03 needs no measurement
and can be done at once.

## Tests

- **Unit and property tests:** the colourable rule; every command with execute and exact undo;
  aligning (equal edges afterwards, aligning twice changes nothing); distributing (equal gaps);
  path curves; pack image sizes, with corrupt headers as in the PCK fuzzing.
- **The mini pack** gets one self-made mixed object (red and brown) with the tag "Colorable" and a
  brown object without it. The brown one must not change by the rule.
- **Screenshots:** mixed object tinted; each kind with tint and adjust; pointed path ends and
  smoothness, zoomed in; floor edge normal, inverted and with a hole; the panels.
- **E2E:** picker for each kind, select similar, align, one undo step each.
- **Local pack test** (`pnpm test:packs`): the samples above as a check with fixed limits.

## Out of scope: planned for phase 18 (version 0.18)

- Colour gradients by brightness, also for the colourable part only, with import and export
- Colours of terrain textures
- A tracing image under the map, optionally exported

Not planned: levels and inverted colours, rotating and mirroring terrain textures, see-through
terrain, free-standing doors (Lumencarta's doors always sit in a wall).

## Risks

| Risk                                               | Mitigation                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| Many colour settings need too much graphics memory | Measured first (P17-02), with the shader as the fallback           |
| Tinted objects in existing maps change their look  | Only marked, mixed images; decided in Q-153                        |
| Packs without the tag keep the old behaviour       | P17-01 measures how many; names and folders as a second sign       |
| Selecting any kind changes how clicks feel         | Single clicks stay as they are; E2E tests for the old cases remain |

## Notes from the implementation

- **P17-01:** the tag "Colorable" is not enough: Forgotten Adventures' glassware has only the word
  in its path, and Dysonesque marks tilesets by their type. All three signs count
  (`docs/behavior/dungeondraft-objects.md`).
- **P17-02:** recoloured copies, made on the CPU by a pure function (ADR-0027). One filter per
  object, as before, took the scene with 5,241 tinted objects from 60 to 5 frames per second.
- **P17-06:** a selection box leaves out doors whose room or wall is inside too: they move and are
  deleted with it. Paths, painted floors, water and roofs can now be dragged as well.
- **P17-07:** a light aligns by its centre, not by its reach, so a row of torches lines up.
- **File format:** one step (v21) for the whole phase instead of one per part: none of the
  intermediate formats would ever be released, and only one reference file needs approval.
- **P17-08:** `Y` selects similar elements; also in the Edit menu and the selection panel.
- **P17-09:** a picked object takes everything along: rotation, scale, mirror, colours, opacity,
  shadow and height. Other kinds hand their texture, colours and the tool's settings to their tool;
  "Picked colours ×" in the tool bar, or choosing another texture, goes back to the plain texture.
- **P17-10:** with roundness 0, the two sides of a corner run on to the diagonal like a picture frame
  (`join: 'frame'` of `wallBand`); the wedge of the mitre join stretched the texture. The path panel
  folds the new values away, because a taller panel covered the map.
- **P17-11:** the plain colour instead of the texture needs no white built-in texture: "Replaces
  them" with saturation −1 and low contrast gives nearly the same. Left out until somebody misses it.
- **Found on the way:** a room that another room merged into lost its posts and its "no wall shadow"
  setting. It keeps everything now, with a test.
- Doors take `color` when they are placed too, and rooms and walls when they are drawn, so that
  picked colours need one undo step.

## State on 2026-12-12

Built, tested and merged into `main`; the references are approved (Q-158). Version set to 0.17.0.
Still open from P17-12: the website guide, which is not in the repository yet.

| Check                                             | Result                                 |
| ------------------------------------------------- | -------------------------------------- |
| Commands: execute, undo, MCP description, example | done                                   |
| Tiled export equals one pass                      | done (`surface-colors.spec.ts`)        |
| Maps of format 20 load unchanged                  | done (migration test)                  |
| 5,241 objects, none tinted and all tinted         | not slower; tinted 59 instead of 5 fps |
| Reference images and file                         | approved (Q-158)                       |
| Acceptance by the maintainer (P17-13)             | accepted, 2026-12-12                   |
