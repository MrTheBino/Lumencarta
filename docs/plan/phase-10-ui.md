# Phase 10 – User interface: implementation plan

**Plan state:** UI-1 and UI-2 approved for implementation (maintainer, 2026-12-10: "setze die
beiden UI-Sachen um"); more items follow while the maintainer builds maps by hand. Further items
need approval before code.

## Goal

The editor is comfortable to use by hand, before it is released (roadmap phase 10).

## Done when (from the roadmap)

- [ ] Every item of the maintainer's UI list is done and accepted on screenshots or in the app.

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
