---
name: make-a-pack
description: Make or update a Lumencarta asset pack (.lcpack) from an artist's images with the Lumencarta MCP tools - sort images into kinds, tag them, define walls and floors, fill in name, author and licence, check and save - so it can be shared or sold. Use when the user wants to turn a folder of map assets into a pack, or change and release a new version of a pack.
---

# Making a Lumencarta pack

A Lumencarta pack (`.lcpack`) is one file with images, tags and wall and floor definitions. Artists
share or sell it; users add it with "Add pack…" in the Packs panel. These tools work on a pack, not
on the map. DungeonDraft packs cannot be opened or copied: they are read-only in Lumencarta.

## 1. Start or open

- New pack: `create_pack` with name, author and licence. Ask the user for the licence if they did
  not say it (e.g. "All rights reserved" for a sold pack, "CC BY 4.0" for a free one). The ID is
  suggested from author and name; it must never change once the pack is shared, because maps find
  its assets by it.
- New version of a pack: `open_pack` with its `.lcpack` file.

## 2. Add and sort the images

- `add_pack_assets` with a `kind` and `files` or a `folder`. Look at the file and folder names to
  choose the kind: objects (furniture, props, trees), walls, tilesets (floor tiles), patterns
  (floor patterns), terrain (ground textures), paths, portals (doors and windows), lights.
- Keep sizes in the file names: `_2x1` means two cells wide and one high, as in DungeonDraft packs.
- Tag what users will search for (`tag_pack_assets`): what it is ("Barrel", "Table"), where it fits
  ("Tavern", "Forest"), the material. Group tags into sets with `set_pack_set` when the pack is
  large.
- Walls: `define_pack_wall` for each wall image; its end cap is the same name with `_end` (e.g.
  `granite.png` and `granite_end.png`), added as a wall too. Floors: `define_pack_floor` with a
  name users will see.
- Roof styles: `add_pack_roof` with the folder of one style. A roof style is four images named
  `tiles` (the roof surface), `edge`, `ridge` and `hip`, as in DungeonDraft; rename the artist's
  files to these names first if they differ. `check_pack` names missing parts.

## 3. Check and save

- `set_pack_info` for a description, the artist's homepage or shop, and a cover image.
- `check_pack`: fix every error; tell the user about warnings you cannot fix.
- `save_pack` with a path ending in `.lcpack`.
- For a new version: raise the version (`set_pack_info` with `bump`: "patch" for fixes, "minor" for
  new assets, "major" when assets were removed or renamed). If `save_pack` answers
  `needs_confirmation`, tell the user which assets were removed or renamed – maps that use them
  will show placeholders – and save with `confirm: true` only when they agree.

## Example

"Make a pack from my folder art/forest, I sell it, my name is Mira":

1. `create_pack` name "Dark Forest", author "Mira", license "All rights reserved".
2. `add_pack_assets` kind "objects", folder "art/forest/props"; kind "terrain", folder
   "art/forest/ground"; kind "walls", folder "art/forest/walls".
3. `tag_pack_assets` the trees "Tree", the rocks "Rock"; `define_pack_wall` for each wall image.
4. `set_pack_info` cover "art/forest/cover.png"; `check_pack`; `save_pack` path
   "mira-dark-forest.lcpack".
