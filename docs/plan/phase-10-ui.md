# Phase 10 – User interface: implementation plan

**Plan state:** draft – collecting the maintainer's list of UI improvements (Q-070). No code
before the plan is approved.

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

**Open question for the plan:** does a lock bind only the editor's hand tools and selection, or
also commands from MCP and plugins? Recommendation: only the hand tools and selection (a lock
protects against slips with the mouse; Claude and plugins name layers explicitly), with the lock
shown in `get_map_state` so Claude can respect it.

_(More items follow.)_
