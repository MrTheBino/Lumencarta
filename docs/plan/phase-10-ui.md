# Phase 10 – User interface: implementation plan

**Plan state:** UI-8 approved (maintainer, 2026-12-10: "A, standardmäßig an, als UI-8 eintragen
und umsetzen"); UI-1 to UI-5 approved for implementation (UI-3 to UI-5: "setze UI-3 bis UI-5
um", 2026-12-10); UI-1 and UI-2 approved (maintainer, 2026-12-10: "setze die
beiden UI-Sachen um"); more items follow while the maintainer builds maps by hand. Further items
need approval before code.

## Goal

The editor is comfortable to use by hand, before it is released (roadmap phase 10).

## Done when (from the roadmap)

- [ ] Every item of the maintainer's UI list is done and accepted on screenshots or in the app.
      (2026-12-10: UI-1 to UI-7 accepted by the maintainer – "Phase 10 ist derzeit ok"; the phase
      stays open, more items follow. 2026-12-13: UI-8 to UI-29 are done too; the new reference
      images are approved, but the items without one have no recorded acceptance.)

## The maintainer's list (collected 2026-12-10)

### UI-1 · Texture picker with previews

**Problem:** the room and wall tools choose wall and floor textures from drop-downs (`<select>`
in `ToolBar.svelte`) that show names only; nobody can tell from a name what a texture looks
like. The same kind of drop-down is used for doors and windows, the floor tool and paths.

**Decided with the maintainer:**

- A button shows a small preview of the current texture and its name; a click opens a picker
  **window next to the tool bar** (not a permanent side bar).
- The picker shows previews in a grid: floors as square tiles, walls as a horizontal strip; a
  search field and a pack filter; built-in textures first, then grouped by pack.
- A row **"Recently used"** on top (no pinned favourites).
- **With a room selected, choosing a texture changes that room's wall or floor** (one undo step),
  as choosing a path texture already does for a selected path.
- One shared component for every texture choice: walls, floors, doors and windows, the floor
  tool, paths, terrain slots, light textures.
- Later, optional: a hover preview of the texture on the map without changing the history.

**Known:** thumbnails of pack images are already made and cached for the asset browser
(`AssetThumb`, thumbnail cache); built-in textures are files in the app.

### UI-2 · Layer bar

**Problem:** the app has only the "Layer" drop-down in the top bar to choose the active layer.
Layers can be added, removed, renamed, reordered and hidden only through commands (MCP); by hand
nobody can create a layer. The model has no limit on the number of layers per floor.

**Decided with the maintainer:**

- A layer bar for the current floor: the layers top to bottom (drawing order), the active one
  highlighted; an eye to show or hide; double click to rename; drag to reorder; buttons to add
  and remove. It replaces the drop-down in the top bar.
- **Locking** a layer.

**Needs for locking:** a `locked` field on layers (new file format version with a migration and
its test, CLAUDE.md rule 4), a command `layer.setLocked` with execute and undo tests and an MCP
tool, and the editor's tools and selection skipping locked layers.

**Decided (maintainer, 2026-12-10):** a lock binds only the editor's hand tools and selection
(it protects against slips with the mouse). Commands from MCP and plugins still change locked
layers, which name their layer explicitly; `get_map_state` shows the lock so Claude can respect
it.

### UI-3 · Choose the packs of a map

**Problem:** every pack in the pack folder is loaded and offered; choosing packs means moving
files out of the folder.

**Decided with the maintainer:** the choice is made **per map** (stored in the map file), like
DungeonDraft's packs per map. No restart: switching on a pack loads it at once (the index is
cached), switching off removes it from the asset browser and the texture picker.

**Sketch:** the map gets a list of enabled pack IDs (new file format with a migration: old maps
use all packs, so nothing changes for them); a command `map.setPacks` with undo and an MCP tool;
in the Packs panel a switch per pack, "all on", "all off" and a search; elements whose pack is
switched off or missing are shown with a clear hint ("pack X is off – switch it on?") instead of
an empty placeholder; `search_assets` and `list_packs` follow the map's choice.

**Decided (maintainer, 2026-12-10):** a new map starts with the packs of the map open before;
switched-off packs do not stay in memory (they are loaded again from the index cache).

### UI-4 · Patterns as room floors (Lumencarta extension)

DungeonDraft offers neither tileset images nor patterns as room floors; floors like the
Forgotten Adventures ones are patterns laid over the room (see
`docs/behavior/dungeondraft-pack-format.md`). **Decided:** Lumencarta also offers the packs'
patterns in the room floor choice, drawn like pack tileset floors (1:1 in map pixels, repeating
from the map origin). The DungeonDraft import and export stay as they are: a room floor that is a
pattern is exported as part of the map image only.

### UI-5 · Room tool with a pattern fill (Lumencarta extension)

**Decided:** an option of the room tool lays a floor area (pattern element) of the chosen
pattern in the shape of the new room, in the same undo step: what one does by hand in
DungeonDraft, in one stroke.

### UI-6 · Every pack wall

**Problem:** the wall choice listed only walls with a wall definition (26 in the maintainer's
packs); DungeonDraft offers every image in `textures/walls/` (531, e.g. all Forgotten Adventures
walls, which have no definitions).

**Decided (maintainer, 2026-12-10, after checking DungeonDraft):** offer them like DungeonDraft,
without the `_end` caps.

### UI-7 · Clean wall junctions (Lumencarta extension)

**Problem (maintainer's screenshot, 2026-12-10):** where a free wall ends on a room wall or on
another free wall, both are drawn on their own: the free wall gets its end cap there, and its band
lies over or under the other wall with a visible edge. Each free wall is built alone
(`wall-band.ts`); only corners inside one wall or room outline are joined. DungeonDraft does not
join separate walls either (maintainer), so there is no reference: our own look, judged on
screenshots.

**Proposal:**

1. Snapping while drawing: a wall end near another wall snaps onto its centre line.
2. Junction-aware drawing: an end that lies on another wall's centre line gets no end cap and is
   drawn under that wall, ending at its centre line (T); two wall ends at one point are joined like
   a corner (L); crossing walls show no edges. Only the map image changes: wall lines for vision and
   dd2vtt stay the centre lines they are.
3. Continuing a wall: a new wall started at the end of an existing free wall extends it (one wall
   element, real corners).

**Decided (maintainer, 2026-12-10):** all three, as proposed.

### UI-8 · A corridor between two doors keeps the doors

**Problem (maintainer's screenshot, 2026-12-10):** two rooms, each with a door; a corridor drawn
with the room tool from door to door touches both rooms, so all three merge into one room. The
walls where the doors were are gone, and the doors with them (a door whose wall is gone is
dropped, ADR-0012): one open room instead of room – door – corridor – door – room. Also, the
merged room takes the tool's wall and floor textures, so drawing the corridor in another texture
changes both rooms.

**Decided (maintainer, 2026-12-10):** rooms still merge (option A). A check box "Keep doors" in the
room tool, **on by default**: a door on the seam, where the new shape meets an existing room, stays
where it is, in a piece of wall across the opening (like the door walls of `generate_rooms`). A door
whose wall the new shape covers on both sides (a room drawn over it) still goes. Without the
option, the seam is open as before. In addition: a merged room keeps the textures of the existing
room it merges into.

**Correction (maintainer, 2026-12-10, after a report of a Claude session):** a corridor that
reaches into the rooms (e.g. half a cell) lost its doors without a word. Now, with "Keep doors" on,
every door where the new shape lies against the outside of its wall stays, however far the shape
reaches into the room. When a merge removes doors, the result says which (`notes`; a message in
the editor).

### UI-9 · Merged rooms keep their floors

**Problem (same report):** rooms joined by corridors become one room with one floor; the side
rooms' floors were lost.

**Decided (maintainer, 2026-12-10):** when rooms merge, the parts whose floor differs from the
merged room's keep it as a floor fill (pattern) over exactly their area.

### UI-10 · MCP: short answers, and the app found with a reduced environment

**Problem (same report):** every command answered with the whole map, so a map with 100+ objects
made each call expensive (the session switched to scripts). And a client that starts the MCP
server without `XDG_RUNTIME_DIR` (the MCP SDK's StdioClientTransport) did not find the running app
and edited its own map (each result said `"mode": "headless"`, which is easy to miss).

**Decided (maintainer, 2026-12-10):** commands answer with `ok`, the undo step, the generated IDs
and notes; `get_map_state` gives the map, optionally one floor or layer, terrain tiles as a count.
The server also looks for the app in `/run/user/<uid>`.

### UI-11 · Paths run out softly

**Problem (maintainer's screenshot, 2026-12-10):** paths end abruptly, as if cut off, instead of
running out into the ground; their sides are hard edges.

**Decided (maintainer, 2026-12-10):** per path a fade at its start and at its end (a length; 0 = a
hard end, e.g. at a door) and soft sides (0–1 of the width), in the path tool, for a selected path
and through MCP. A general masking brush for every layer only if it turns out to be needed.

### UI-12 · Posts at wall corners (Lumencarta extension)

**Problem (mood reference, Q-109):** buildings in professionally drawn maps have posts where their
walls meet; Lumencarta's walls run into each other without them.

**Decided (maintainer, 2026-12-11, Q-121):** posts at wall corners, from built-in images or pack
objects, set per wall style. Lumencarta's own design (no DungeonDraft reference):

- **Model:** rooms and free walls get an optional `posts: {texture, size}`. The texture is a
  built-in post (wood, stone) or a pack object image, and the size is in cells. Absent: no posts.
- **Where:** at every corner where the wall turns by at least 30°, and at the open ends of free
  walls.
- **Look:** a square image centred on the corner, turned with the outgoing wall, drawn above the
  wall.
- **Commands:** `set_room_style` and `set_wall_style` take `posts` (null removes them).
- **Desktop:** the room and wall panels get a "Posts" choice and a size.
- **Format:** 19.

### UI-13 · Escape closes the modal dialogs

**Problem (found in phase 16):** the settings dialog did not close with Escape. Its backdrop
blocked the map until it was closed with its button; the shortcuts dialog was the same.

**Decided (maintainer, 2026-12-11, Q-127):** Escape closes the settings dialog (like "Cancel":
nothing is saved) and the shortcuts dialog. The editor does not also react to the key. Panels
that do not block the map (lighting, look, shadows, export) keep Escape for the editor, where it
cancels drawing, clears the selection or goes back to Navigate.

### UI-14 · The Map… button shows when its panel is open

**Problem (maintainer, 2026-12-11):** "Map…" is not highlighted while its panel is open, unlike
"Shadows…" and "Lighting…".

**Decided (maintainer, 2026-12-11):** it shows as active like the other panel buttons.

### UI-15 · Editing paths: found easily, extended at their ends

**Problem (maintainer, 2026-12-11):** paths should get an edit mode to move, delete and add
points.

**Found:** the path tool has edited paths since phase 6. Click a path, then:

- drag a point to move it;
- double-click the line to insert a point;
- right-click a point to remove it.

Nothing told the user about it, and a path could not be extended beyond its ends.

**Decided (maintainer, 2026-12-11):**

- **Hint:** the path panel says how editing works while a path is selected.
- **Extending:** a click on an end point (without moving it) starts adding points beyond that
  end, as free walls continue (UI-7).
  - Each click adds a point.
  - Enter or a double click finishes, as one undo step.
  - Backspace removes the last new point; Escape or a right click cancels.

### UI-16 · Bug: the app froze on a forest map in moonlight

**Problem (maintainer, 2026-12-11):** a Claude session built a forest map through MCP in the
running dev app, with the sun on. After about 40 large tree tops and many bushes, ferns and
mushrooms, the app stopped responding. Every `render_preview` ran into the 30 s timeout.

**Found:**

- On every change the light map computed the long shadows of all objects with a height, and
  joined them to the result one by one. The cost grows about with the square of the number of
  objects. Measured on a similar scene: 13.7 s per change, on the app's main thread.
- Each image whose outline finished loading started another full update. Each preview and export
  makes a light map of its own, so it paid this once per image as well.

**Decided (maintainer, 2026-12-11):**

1. Keep the shadow of each object; a change computes the shadows of the changed objects only.
2. No union one by one: the shadows are drawn into the mask one over the other. Where one area
   is needed, it is one union of all.
3. Coarser outlines for shadows.
4. Outlines that finish loading together give one update.

### UI-17 · A selected path is edited right away

**Problem (maintainer, 2026-12-11):** selecting a path should show what can be done with it.
Editing its points needed the path tool; the select tool showed only texture, width and
"Closed loop".

**Decided (maintainer, 2026-12-11):** a path selected with the select tool (alone) is in edit
mode at once: its points show and can be dragged, removed (right click), inserted (double click
on the line) and extended at the ends, as with the path tool (UI-15). The panel says how.

### UI-18 · The texture picker's search field was squeezed

**Problem (maintainer, 2026-12-11, screenshot):** with real packs the search field of the
texture picker was only a few pixels wide.

**Found:** the pack list is as wide as its longest pack name, and the search field could shrink
to nothing.

**Decided (maintainer, 2026-12-11):** the search keeps at least 8 em; the pack list takes at
most 45 % of the row and shortens long names.

### UI-19 · The app always starts maximized

**Decided (maintainer, 2026-12-11):** the editor window always opens maximized (not full
screen: the title bar and the desktop's panels stay).

### UI-20 · Export: choose the image size

**Problem (maintainer, 2026-12-11):** the exported image is too large for Foundry, and only the
pixels per grid cell set its size.

**Decided (maintainer, 2026-12-11):** the export panel offers the longest side of the image,
with the maintainer's table of how Foundry copes with scene sizes:

| Size     | Performance                                 |
| -------- | ------------------------------------------- |
| 2048 px  | very good                                   |
| 4096 px  | good, also on weaker computers (default)    |
| 6144 px  | good on modern hardware                     |
| 8192 px  | sensible limit for large maps               |
| 12288 px | depends on the hardware, possibly a problem |
| 16384 px | very demanding, not recommended in general  |

The pixels per grid cell follow from it, as whole pixels so the grid stays exact in Foundry;
they can still be typed ("Own"). WebP export was already there (and the `.lcscene` images are
WebP).

### UI-21 · Bug: the export's progress bar did not show

**Problem (maintainer, 2026-12-11):** the export panel shows no progress while it exports.

**Found (measured):** the export rendered tile after tile without giving the window a chance to
draw. A 1.2 s export in the test browser drew 2 frames, both with the progress at 0. Progress
was reported per band of rows (up to 64 MB, often only 2 or 3 per image).

**Decided (maintainer, 2026-12-11):** the progress shows during the export.

### UI-22 · A note after saving

**Problem (maintainer, 2026-12-11):** saving gives no sign that it worked.

**Decided (maintainer, 2026-12-11):** after saving, a note at the bottom says where the map was
saved; it goes by itself after a few seconds.

### UI-23 · A classic menu bar

**Decided (maintainer, 2026-12-11, Q-136):** a menu bar drawn by the app (1a) above the top
bar: File, Edit, View, Map, Settings, Help. First the top bar's buttons were to stay (2a); then,
seeing the menu: what is in the menu goes from the top bar.

### UI-24 · About Lumencarta is a dialog

**Problem (maintainer, 2026-12-11):** Help → About Lumencarta showed a note at the bottom; it
should be a dialog with text.

**Decided (maintainer, 2026-12-11):** a dialog with the version, what Lumencarta is, the licence
and the fonts' licence; Close, Escape or a click beside closes it.

### UI-25 · Transparency of objects

**Asked (maintainer, 2026-12-11):** objects should get an alpha value (transparency).

**Decided (maintainer, 2026-12-11, Q-140):** an opacity of 0–100 % per object. Its drop shadow
fades with it (1a); long shadows and light blocking stay as they are (2a); tint and opacity are
independent (3a).

### UI-26 · Bug: errors at start from a destroyed light map

**Problem (maintainer, 2026-12-11, log):** at start the dev app logged "null is not an object"
errors from the light map (`this.sprite`, `this.effects`, `this.context`).

**Found:** when the packs are loaded the app rebuilds its view (`packsChanged`) and destroys the
old one. Its light map still had light textures and object outlines loading (and, since UI-16,
the batched outline update); when they finished they updated and redrew the destroyed objects.

**Fixed:** a destroyed light map ignores those callbacks and drops its `onChange`.

### UI-27 · The version in the window title

**Decided (maintainer, 2026-12-11):** the window title shows the version next to "Lumencarta",
e.g. "Untitled map – Lumencarta 0.16.0".

### UI-28 · Outline view

**Asked (maintainer, 2026-12-12):** a mode that shows the lines of all walls, the doors and so on.

**Decided (maintainer, 2026-12-12):** View → Outlines, a switch with a key. The map stays visible,
dimmed, below the lines (a); not lines alone (b), nor a cycle of both (c). Editing goes on as
usual, exports never show the lines.

### UI-29 · Ask before unsaved changes are lost

**Asked (maintainer, 2026-12-12):** before a new map, opening a map and quitting, the app asks the
user, otherwise changes to the current map could be lost.

_(More items follow.)_

## Implementation (UI-1, UI-2)

**UI-1 texture picker**

- `apps/desktop/src/editor/texture-options.ts` (pure, unit tested): options per kind of choice
  (`wall`, `floor`, `pattern`, `portal`, `path`, `terrain`, `light`) from the built-ins, the packs'
  wall and tileset definitions and the catalog; search over name, pack and path; groups;
  "recently used" (8 per kind, kept in the webview's local storage).
- `PackService.textureThumbUrl`: built-in files directly, pack images through the existing
  thumbnail cache; "no image" when a pack names a file it does not contain.
- `TexturePicker.svelte` (button with preview; window next to the button, i.e. next to the tool
  bar or the panel; search, pack filter, recently used, "No floor" for rooms) and
  `TextureThumb.svelte` (walls as strips, other textures as squares).
- Used in the tool bar (wall, room floor, door/window, floor tool, path), the selection panel
  (room wall and floor, wall, door/window, path, floor) – a selected room or element changes at
  once, one undo step – the terrain panel and the light fields. The door tool now also offers the
  packs' portal textures.
- Tests: `texture-options.test.ts`; e2e `texture-picker.spec.ts` (previews load, the window opens
  beside the tool bar, search, Escape, recently used, a selected room changes in one step each);
  the three e2e tests that used the old drop-downs choose through the picker
  (`chooseTexture` in `e2e/scenes.ts`). Screenshots: `texture-picker.png` (new), `terrain-tool.png`
  (changed: the terrain panel shows the picker), approved (Q-071). Found while making the
  reference: thumbnails reloaded whenever the options were rebuilt (flicker); they now reload only
  when the texture changes. The picker sets its own visibility, because it lives in the tool bar,
  which map screenshots hide.

**UI-2 layer bar**

- Core: `Layer.locked?: true` (present only when locked, so undo is exact), command
  `layer.setLocked` (MCP `set_layer_lock`) with execute, undo and random-script tests; file format
  12 (identity migration from 11; reference `v12-example.lumencarta`, approved in Q-071).
- Desktop: `LayerBar.svelte` in the lower right of the map (layers top first, active highlighted,
  eye, lock, double click to rename, drag to reorder, add above the active layer, remove the
  active one; floor choice when there are several floors); the "Layer" drop-down in the top bar
  is gone. `editor/layer-lock.ts` (unit tested): every change by hand goes through
  `EditorController.#run`, which refuses changes to elements or layers that are locked; selection
  and path editing skip locked layers. MCP and plugins are not bound (decided).
- The layer bar is hidden in map screenshots like the tool bar (`e2e/screenshot.css`); raw canvas
  comparisons use `canvasImage` with the same style. Tests: `layer-lock.test.ts`, e2e
  `layer-bar.spec.ts` (add, rename, drag, hide, remove with the undo labels; a locked layer refuses
  selection and drawing by hand with a message, a command still changes it); screenshot
  `layer-bar.png` (new), approved (Q-071).

## Implementation (UI-3 to UI-5)

**UI-3 packs per map**

- Core: `MapState.packs?` (absent: every pack), command `map.setPacks` (MCP `set_map_packs`; IDs
  sorted, once each; undo exact; in the random scripts); `EditorSession.createMap` gives a new map
  the packs of the map before; file format 13 (identity migration; reference
  `v13-example.lumencarta`, approved in Q-072).
- MCP: `search_assets`, `list_wall_styles` and `list_styles` search only the open map's packs;
  `list_packs` says `usedByMap` (tests in `catalog.test.ts`).
- App: `PackService.load` scans the folder and keeps only the map's packs, `choose` switches
  without a restart (newly used packs come from the index cache, the contents of unused ones are
  released; asset counts stay for the panel). The controller follows every change of the choice
  (Packs panel, undo, a new or opened map, Claude). Packs panel: a box per pack, "All on" (the map
  follows the folder again), "All off", search, and a notice for packs the map's elements use that
  are off ("Switch on") or not in the folder. The asset browser says "This map uses no packs"
  instead of "No packs loaded" when all are off.
- Browser build: `?patternpack` adds a small self-made pack with two floor patterns and an object.
- Tests: `packs-off.test.ts`; e2e `packs-per-map.spec.ts` (choose, undo, notice and "Switch on",
  a new map inherits); screenshot `packs-panel.png` (new), approved (Q-072). `assets.spec.ts` now expects
  the panel's new summary ("This map uses 1 of 1 packs" instead of "1 loaded").

**UI-4 patterns as room floors:** the room floor choice also lists the packs' patterns
(`texture-options.ts`); drawing needed no change (room floors and pattern areas tile the same
way). `list_wall_styles` tells Claude that a room floor may be a pattern.

**UI-5 room tool with a pattern fill:** "Fill" in the room tool (texture picker with "No fill");
the controller adds the room and a pattern area of the same shape in one transaction, labelled
"Add room with floor pattern". The cut tool cuts rooms only, so a fill stays where a room is cut
away (cut the floor with the floor tool's "Erase").

Screenshot `room-pattern-floors.png` (new): a room with a pattern floor and a room with a pattern
fill over its floor and under its walls, approved (Q-072).

## Implementation (UI-6)

`texture-options.ts` offers the catalog's wall images (not `_end` caps) besides the definitions;
`CatalogService.packStyles` lists them for `list_wall_styles`. Drawing needed no change. Browser
build: `?wallpack` adds a self-made pack with a wall without definition and its end cap. Tests:
`texture-options.test.ts`, `catalog.test.ts`, e2e in `packs-per-map.spec.ts`. That e2e test
found that Escape in the texture picker also reached the editor and switched the tool; the picker
now keeps Escape to itself (regression check in the same test). No screenshot change: walls are
drawn by the same code as before.

## Implementation (UI-7)

- Geometry (`wall-junctions.ts`, unit and property tests): `wallJunctions` classifies each end of
  an open wall as free (cap), tee (on another wall's line, within 1/8 cell) or corner (at another
  wall's end; the later wall is drawn over); `wallDrawOrder` draws walls before the walls they end
  on; `extendEnds` prolongs the over-drawn wall of a corner by half its thickness.
- Render (`floor-content.ts`): free walls get their own pass under the room walls, in that order;
  caps only at free ends (not at door cuts' neighbours), the corner end prolonged. Only the image
  changes; wall lines for vision, light and dd2vtt are the same centre lines. The generator's door
  walls (free walls across corridor mouths) now meet the room walls cleanly too.
- Core: command `wall.extend` (MCP `extend_wall`): continues an open free wall at its start or
  end; doors keep their place (their distance along the wall grows when the start moves); undo is
  exact (layer patch).
- Desktop: wall points snap onto other walls within 12 screen pixels (a free wall's end first,
  else the nearest wall line), and a new open wall that starts or ends at the end of a free wall
  with the same texture extends that wall (`wall-snap.ts`, unit tested).
- e2e `wall-junctions.spec.ts`: the junction scene (tees on the room wall and on a free wall, a
  corner, a crossing, a free end), zoomed screenshots of a tee, a room tee and a corner (the
  details are smaller than the usual screenshot tolerance), and drawing a wall that snaps and
  continues. References `wall-junctions.png`, `wall-junction-tee.png`, `wall-junction-room.png`,
  `wall-junction-corner.png` (new) and `generate-rooms.png` (changed: the door walls' caps are
  gone), approved (Q-073).
- Observed once (2026-12-10) under the full parallel `pnpm check`: `water.spec` screenshot with 52 %
  of the pixels different (an incompletely drawn image); it passed alone three times and in the
  next full run. Not changed or loosened; if it repeats, raise a question (like Q-050).

## Implementation (UI-8)

- Core: `room.add` (MCP `add_room`) takes `keepDoors` (default false, so MCP behaviour does not
  change unasked; the room tool sends true). `seam-doors.ts` finds the doors and windows of the
  touching rooms on the seam: just outside their wall lies the new shape, but it does not reach
  half a cell into their room (otherwise the room was drawn over the door, which goes as before).
  The opening is where a line 2 px beside the wall crosses the new shape's outline, at least as
  wide as the door. Each such door moves, with its ID and every property, onto a new free wall
  `<room id>-door-wall-<n>` across the opening, in the wall texture and join of its old room; its
  centre stays where it was. One undo step (layer diff).
- A merged room keeps the wall, floor and join of the existing room it merges into (before: the
  tool's textures, which changed the existing rooms).
- Desktop: check box "Keep doors" in the room tool, on by default.
- Tests: `seam-doors.test.ts` (both doors kept, every property, the wall pieces, undo exact; off:
  open seam; wider and narrower corridors; a room drawn over a door; textures kept; property test
  over corridor positions and heights), `tools.test.ts`, e2e `keep-doors.spec.ts` with the
  maintainer's case drawn by mouse, reference `keep-doors.png` (Q-087).

## Implementation (UI-8 correction, UI-9, UI-10)

- UI-8 correction: `seam-doors.ts` keeps every door whose outside the new shape covers (the
  "drawn over the door" exception is gone). `addRoomArea` returns `notes` naming the doors and
  windows a merge removed; commands can return notes (`CommandOutcome.notes`), the document and
  the session pass them on, MCP returns them, the editor shows them as a message. Regression tests
  for the reported case (corridor half a cell into both rooms) in core and e2e.
- UI-9: `floorFills` in `rooms.ts`: the first touching room's floor becomes the merged room's
  floor; the other rooms, then the new shape where it covers no room, get one pattern per texture
  (`<id>-floor-<n>`) right after the room in the layer. A part without a floor gets none (a pattern
  cannot remove the room's floor). Tests `merge-floors.test.ts`, e2e `merge-floors.png` (Q-088).
- UI-10: the session reports the IDs it generated (`generated`). The MCP server trims answers
  (`tools.ts`): commands return `ok`, `step`, `generated`, `notes`, `unsaved`; create, open,
  undo, redo and save return the map's outline (floors, layers, element counts) and the history
  without step lists; `get_map_state` takes `floorId`, `layerId`, `terrainData`. Discovery tries
  `XDG_RUNTIME_DIR`, then `/run/user/<uid>`, then the temporary folder (`discoveryDirs`).
- Skill `dungeon-design`: corridors with `keepDoors`, notes, short answers, grass inside rooms
  (no floor plus terrain, or a grass floor fill).

## Implementation (UI-11)

- Model: optional `fadeStart`, `fadeEnd` (map pixels) and `softEdge` (0–1) on paths, stored only
  above 0; format 16 (nothing to migrate). `draw_path` and `update_path` take them in cells by
  default; 0 removes one.
- Render: a path with any of them is drawn by its own shader on the same band (`u` along the line
  in map pixels, `v` across): alpha ramps over the fade lengths at the ends of an open path and
  over the soft part of the half width at the sides. Paths without them are drawn as before.
- Desktop: a path panel next to the tool bar (Run out at the start, at the end, Soft sides): values
  for new paths, or for the selected path (one undo step per change). Map screenshots hide it like
  the light panel.
- Tests: core commands (cells to pixels, 0 removes, undo exact), e2e `path-soft.spec.ts` (a hard
  path, a trail fading at both ends with soft sides, cobbles fading at the end; the panel on a
  selected path). References `v16-example.lumencarta` (the example trail fades over its last two
  cells with soft sides) and `path-soft.png` (Q-103).

## Implementation (UI-12)

- **Geometry:** `wallCorners` (`packages/geometry`) gives the corners of a wall line that turn by
  at least 30° and the ends of an open line, each with the direction of its outgoing wall.
- **Model:**
  - `postsSchema` with `{texture, size}` (0.1–2 cells), optional on rooms and free walls;
    format 19, nothing to migrate.
  - `set_room_style` and `set_wall_style` take `posts`; null removes them.
  - Built-in `post-wood` and `post-stone` are 128 × 128 images, generated and CC0; the existing
    textures are unchanged.
- **Render:** posts are drawn in the same step as the wall's textures, after the wall, so they
  always lie above it. A missing image gives a placeholder square.
- **Desktop:** the room and wall panels have "Posts" (None, Wooden, Stone; Pack object when one
  is set) and "Size". An object dragged from the asset browser onto the field becomes the posts.
- **Tests:**
  - geometry with a property test;
  - core commands for set, remove, undo and refusals;
  - E2E `posts.spec.ts`: a zoomed image of room and free wall posts, and the panel.
- **References:** `v19-example.lumencarta` (room `id-8` with wooden posts) and `posts-zoom.png`;
  `roofs-outline.png` changes because the room panel in that image has the new "Posts" row
  (Q-122).

## Implementation (UI-13)

- Both dialogs listen for Escape in the capture phase while open, close themselves and stop the
  key, as the texture picker does.
- E2E `dialog-escape.spec.ts` checks that both close and that the active tool stays.
- `shortcuts.spec.ts` pressed Escape and then clicked "Close", relying on Escape not closing the
  dialog; it now expects Escape to close it (the decided behaviour).

## Implementation (UI-14, UI-15)

- **UI-14:** `class:active` on the Map… button, which has a test id now (`map-button`).
- **UI-15:**
  - **Starting:** a click without movement on an end handle of an open, selected path starts
    `#pathExtend`. Before, such a click sent an unchanged `path.update`, which failed quietly.
  - **Drawing:** clicks add points; the preview draws them and the line to the pointer.
  - **Keys:** Enter (`drawing.finish`), a double click, Backspace (`drawing.undoPoint`), and
    Escape or a right click.
  - **Result:** extending at the start puts the new points before the first one, in path order.
  - **Hint:** the path panel shows the editing hint while a path is selected.
- **Tests:** E2E `path-extend.spec.ts`:
  - it extends at the end (Enter) and at the start (double click), each one undo step, and
    Escape changes nothing;
  - it checks the Map… button's state.
  - The scene lies to the right of the path panel: `mapPoint` caught the first placement under
    the panel.

## Implementation (UI-16)

- **Geometry:** `casterShadow` is the shadow of one caster. `longShadows` joins all of them in one
  Clipper pass (`unionAll`) instead of one union per caster. The test scene (40 tree tops, 150
  small plants) went from 13.7 s to about 0.7 s.
- **Light map:** a cache of shadows per caster (object or roof element, and one entry for the
  walls), keyed by what the shadow depends on: the element itself, the light's direction, the
  shadow length, the cell size and the outline. The mask draws the cached areas one over the
  other, which gives the same pixels as their union. All screenshot tests stayed unchanged.
- **Outlines:** a finished outline schedules one update for when no texture is loading. It waits
  one more task, because a mask's outline is stored in a callback that runs after the texture
  cache reported idle; without that task the last outline started a second update.
- **Point 3 was not needed:** an outline comes from the image's alpha at 64 pixels at most and is
  already simplified by one mask pixel, about 20 map pixels for a tree of 5 cells. Simplifying
  more would only change how the shadows look.
- **Side effect fixed:** before, an outline that loaded after the first update reset the flag
  the sun relied on, so the long shadow of a new image could be missing until the next change.
  The cache is keyed by the outline itself now.
- **Tests:**
  - Geometry: a property test (one union equals joining one by one), and a timing test on a
    smaller forest scene: one union must be at least 4 times faster than joining one by one,
    measured in the same run (about 30 times). A fixed time limit failed under the coverage run
    on a busy machine (5.4 s against 0.7 s alone), so the test compares instead.
  - E2E `sun.spec.ts` uses counters of the light map (`sunStats`):
    - adding or moving one of 41 objects computes one shadow;
    - three outlines that load together draw the mask once;
    - the export shows the shadow of an object whose image was loaded only then.

## Implementation (UI-17)

- **Edited path:** the path tool's selected path, or the only selected element of the select
  tool when it is a path (`#editedPathId`). Handles, point hits, the preview and
  `updateSelectedPath` use it.
- **Clicks:** `#pathEditDown` holds the editing part of the path tool's click (extending, a
  point's drag or removal, a double click inserting a point). The path tool keeps selecting and
  deselecting paths around it. In the select tool it runs first when a single path is selected;
  a single click or drag on the line still selects and moves as before.
- **Keys:** while a path is extended, keys count as drawing: Backspace removes the last new point
  and no longer deletes the selected path, Enter finishes.
- **Panel:** the Path section of the selection panel shows the editing hint
  (`select-path-hint`).
- **Test:** E2E `path-extend.spec.ts` selects a path with the select tool, then drags a point,
  inserts and removes one, and extends the end (Backspace, Enter); each is one undo step and the
  path stays selected.

## Implementation (UI-18)

- CSS in `TexturePicker.svelte`: search `min-width: 8em`; pack list `flex: 0 1 auto`,
  `max-width: 45%`.
- **Test:** E2E `texture-picker.spec.ts` adds a long pack name to the list. The search then stays
  at least as wide as the list, and the list at most 45 % of the picker. Before the fix the search
  was 14 px wide. The picker's reference image is unchanged (the test pack's name is short).

## Implementation (UI-19)

- `src-tauri/src/lib.rs`: the hidden main window is maximized, then shown (no jump from the
  default size). The render mode stays hidden and is not maximized.
- **Checked by hand** on KDE Plasma (XWayland, `xdotool getwindowgeometry`): 1280 × 800 before,
  2784 × 1525 (the screen's work area) after. No automated test: the CI smoke test runs under
  Xvfb without a window manager, where nothing is ever maximized.

## Implementation (UI-20)

- `apps/desktop/src/editor/export-size.ts`: `IMAGE_SIZES`, `DEFAULT_MAX_SIDE` (4096) and
  `pixelsPerGridFor(map, maxSide)`: the most whole pixels per cell whose image fits, within the
  field's limits (16 to 1024). Unit and property tests in `test/export-size.test.ts`.
- `ExportPanel.svelte`: "Image size (longest side)" above "Pixels per grid cell". Choosing a
  size sets the pixels per cell; typing them switches the size to "Own". The panel starts at
  4096 px for every format.
- E2E `import-export-ui.spec.ts`: starts at 136 px per cell (4080 × 2720 for 30 × 20 cells),
  8192 px gives 8190 × 5460, typing switches to "Own". Before, the test expected the old start
  value of 256 px per cell (7680 × 5120); the decided start value is 4096 px.
- New reference `export-panel.png` (the panel has one more field): Q-132.

## Implementation (UI-21, UI-22)

- **UI-21:**
  - `renderMapImage` takes `onTile`, called and awaited after each tile with the share of tiles
    done.
  - The export (image and `.lcscene`) reports its progress there. At most every 100 ms it then
    waits one task (a `MessageChannel` message; hidden windows throttle timers, not messages),
    so the window draws the bar.
  - Each pause costs the editor a frame. With a pause after every tile, the tiled moonlight
    export test (many 70 px tiles) took 9.2 s instead of 4.4 s and timed out under load; with
    at most one pause per 100 ms 4.8 s, still timing out in the full parallel run.
  - So the map view's ticker stops while an export runs (the window draws only the panel):
    4.2 s, faster than before UI-21.
  - E2E `import-export-ui.spec.ts` records the panel's progress bar in every drawn frame of an
    export and expects at least three values between 0 and 1. Before the fix: none.
- **UI-22:**
  - `save` and `saveAs` show "Saved to <path>." in the message banner at the bottom on success.
  - The note goes after 3 s unless another message replaced it.
  - E2E `save-note.spec.ts`: Ctrl+S shows the note at the bottom, and it is gone within 6 s.

## Implementation (UI-23)

- `apps/desktop/src/editor/menu.ts`: the menus as data. An entry runs a shortcut's action by
  its ID (`controller.runShortcutAction`), so menu, button and key do the same; the shortcut is
  shown next to it. Switches (grid, snap, floor below, roofs, layer bar, asset browser, the map
  panels, recording) show a check mark. Quit closes the window (and asks about unsaved changes);
  About shows the version and licences.
- `MenuBar.svelte`: `role="menubar"` with menus and (checkbox) menu items. Click opens; with a
  menu open, pointing at another title switches. Alt + the underlined letter opens a menu and
  focuses its first entry; arrows move and switch menus, Enter or Space runs, Escape or a click
  beside closes. While a menu is open, keys go to it alone (not also editor shortcuts: Enter,
  Escape, "E", …).
- The bar sits above `.layout`, which is 26 px shorter: the panels inside keep their places and
  sizes. The screenshot tests' viewport is 26 px taller (1280 × 746), so the editor area below
  the bar keeps the size the references were made with. Without that, the layer and floor bars
  covered the bottom of the test map (clicks missed) and the pack editor's image was shorter.
- The top bar keeps what the menu has not: the Map / Pack editor switch, the history list and
  the status. New, Open, Save, Save as, Export, Undo, Redo, Assets, Packs, Plugins, Settings,
  Rec, "?", Map…, Shadows…, Lighting…, Look…, Grid, Floor below, Snap and Fit are gone from it.
  While actions are recorded, "● Recording" shows there (the menu shows it only when open).
  Undo and Redo name their step in the menu ("Undo Place asset"), as the buttons' tooltips did.
  UI-14's highlighted Map… button became the check mark of Map → Map properties….
- The E2E tests that clicked those buttons run the menu entries now (`menu(page, id)` in
  `e2e/scenes.ts`).
- The check mark (✓) was not in the shipped fonts; the font test (Q-129) caught it and
  `ui-fonts.py` added it.
- Tests: `test/menu.test.ts` (menus, Alt letters, unique entries, shown shortcuts exist); E2E
  `menu-bar.spec.ts` (click, switches, disabled Undo, click beside; Alt+V, arrows, Enter;
  Escape does not reach the editor) and the screenshots `menu-file.png` (Q-137) and
  `top-bar.png` (Q-138).

## Implementation (UI-24)

- `AboutDialog.svelte`, opened by Help → About Lumencarta (`ui.aboutOpen`): version
  (`APP_VERSION`), a short description, the MIT licence and the Noto fonts' SIL Open Font
  License. Escape closes it without reaching the editor (as UI-13), as do Close and a click
  beside it.
- E2E: `menu-bar.spec.ts` opens it from the menu, checks version and licence, takes the
  screenshot `about-dialog.png` (Q-139) and closes it; `dialog-escape.spec.ts` checks Escape.

## Implementation (UI-25)

- **Model, format 20:** optional asset `opacity` (0–1; absent = opaque, commands never write 1).
  Migration 19 → 20 changes nothing. New reference `v20-example.lumencarta`: the example crate
  at 80 % (Q-141).
- **Commands:**
  - `place_asset` and `update_assets` take `opacity` (1 removes it);
  - `scatter_assets` takes an `opacity` range like scale. A fixed value draws no random number,
    so the objects land where they would without it.
  - Tests: execute and undo, the property test of `asset.update` with opacity, out-of-range
    values refused.
- **Drawing** (`FloorContent`, so editor and exports alike): the object's container gets the
  opacity. Its drop-shadow silhouette gets it too, inside its shadow group (one strength and one
  blur for all objects of the group). So a 50 % object throws a shadow half as dark, and its own
  shadow shows through it.
- **Panel:** "Opacity" slider in the object panel, for all selected objects in one undo step.
- **Tests:**
  - E2E `opacity.spec.ts` measures exported pixels: a 50 % crate is half crate, half background;
    its shadow is half as dark as the opaque crate's; over its own shadow it mixes with that.
  - The screenshot `opacity.png` shows objects at 100, 50 and 20 %.
  - The object panel's two screenshots show the new slider (Q-141).

## Implementation (UI-26)

- `LightMap`: `#destroyed`, set in `destroy()` together with `onChange = undefined`; the outline
  load and the batched outline update return early when it is set (a light texture already
  checked its mesh, its `onChange` is gone now).
- E2E `sun.spec.ts`: with the moon on, three objects with images not loaded yet and a light are
  placed, then the view is rebuilt at once (`packsChanged`); no page error may follow. Before the
  fix: "Cannot read properties of null (reading 'clear')".

## Implementation (UI-27)

- `ui.title` adds `LUMENCARTA_VERSION`; the window's first title in `tauri.conf.json` too, set by
  `pnpm version:set` and checked by the version test. E2E `menu-bar.spec.ts` reads the version
  from the root `package.json` and expects it in the page title.

## Implementation (UI-28)

- **One function for the lines:** `wallLines(floor, {cutSecretDoors})` in core gives the wall
  pieces and the chords of doors and windows of the visible layers. It replaces three near copies:
  the dd2vtt export, the Foundry scene and the light blockers use it, and the outline view too, so
  the view shows the lines an export writes. All export references are unchanged.
- **`OutlineView`** (render), above the dimmed map (60 % background colour) and below the light
  markers and tool previews:
  - walls with their corner points (on curves only some of them);
  - doors by state (closed, open as a thin line, locked), secret doors and windows, each with ticks
    across the wall at both ends;
  - the reach of lights, stairs, openings, and objects that block light by the outline the light
    map uses; roofs as outlines.
  - Lines are 2 to 5 screen pixels wide at every zoom; they are drawn again in quarter-octave
    steps of the zoom.
- **Switch:** `view.outlines`, key **N**, View → Outlines. `OutlineLegend` names the colours at the
  bottom of the map; the mouse goes through it. As with roofs shown as outlines, a click picks a
  roof at its edge only. Not saved, off at start.
- A secret door has its own colour; in `.lcscene` it is a secret door, in dd2vtt a plain wall
  (Q-026).
- **Tests:** core `wall-lines.test.ts`; E2E `outlines.spec.ts`: key and menu, the normal view comes
  back exactly, export and undo history do not change; screenshots of the view, zoomed in, and of
  the legend (Q-150).

## Implementation (UI-29)

- **Before:** New and Open asked with a system dialog ("discard?") without a way to save. Closing
  the window asked too, but **File → Quit did nothing**: `getCurrentWindow().close()` needs the
  permission `core:window:allow-close`, which was missing. The pack editor never asked.
- **One question for all cases:** `UnsavedGuard` (`unsaved.svelte.ts`) and `UnsavedDialog`:
  "Save the changes to “…”?" with Don’t save, Cancel and Save. Escape cancels. A cancelled file
  dialog or a failed save counts as cancel, so the work stays open. Without changes nothing is
  asked.
- **Asks on:** New, Open, File → Quit and closing the window; the same for the pack of the pack
  editor. Quitting asks about the map first, then about the pack.
- "Don’t save" while quitting also removes the recovery copy (P11-03).
- **Tests:** E2E `unsaved.spec.ts`. `capabilities.test.ts` compares the window calls in the sources
  with the permissions. The start-up self-test (`LUMENCARTA_SMOKE`) now ends by closing the window
  as File → Quit does, so `pnpm smoke`, `pnpm install-check` and CI fail when the close is refused
  (checked by removing the permission).
