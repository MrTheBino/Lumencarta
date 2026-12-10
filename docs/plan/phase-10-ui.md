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

_(More items follow.)_
