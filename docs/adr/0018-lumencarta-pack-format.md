# ADR-0018: Lumencarta pack format

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 9

## Context

New assets (own, freely licensed, or published by creators for Lumencarta) need a pack format of
their own; DungeonDraft packs are read-only and never converted (CLAUDE.md). It must work for very
large packs (10,000 to 100,000 assets): fast to index, images read on use, no unpacking. Q-064
chose a folder or an uncompressed archive.

## Decision

1. **A pack is one `.lcpack` file: a zip archive whose files are stored without compression.**
   Inside: `pack.json` (`format: "lumencarta-pack"`, `formatVersion: 1`, `id`, `name`, `version`,
   `author`, `license`), images under `textures/<kind>/…` (the same kinds as DungeonDraft:
   objects, terrain, walls, portals, paths, lights, tilesets, …), optional `tags.json` (`tags` and
   `sets` like DungeonDraft's tags file), optional `data/walls/*.json` and `data/tilesets/*.json`
   (like DungeonDraft's wall and tileset definitions). Footprints come from `_WxH` in file names,
   as in DungeonDraft packs.
2. **The zip directory is the index.** One read of the directory gives every file with its offset
   and size; images are read in place on use, exactly like files in a Godot PCK. So the existing
   catalog, search, asset browser, thumbnails and texture loading work for both formats unchanged;
   `loadPack` tells them apart by the first bytes (`PK` or `GDPC`). Local headers have no extra
   field (checked on the first file), so data offsets follow from the directory alone. Zip64
   records allow packs over 4 GiB.
3. **`lumencarta-pack build <folder> [out.lcpack]`** (`pnpm lumencarta-pack`) builds a pack from a
   folder, one file at a time (packs larger than memory), with a fixed date so the same files give
   the same pack. Standard zip tools can list and check it.
4. **Thumbnails stay the app's job**: made from the images on first view and cached (ADR-0010).
   This replaces the plan's pack-supplied thumbnail atlases and binary index: the zip directory is
   already a compact index (10,000 assets load and are catalogued in about 30 ms; the editor is
   ready with them in about 1 s), and atlases would duplicate every image.

## Consequences

- A pack folder may hold DungeonDraft packs and Lumencarta packs side by side; maps reference
  assets of both by pack ID and path.
- Packs from other zip tools are refused with a clear message unless rebuilt with
  `lumencarta-pack` (they may compress files or use extra fields).
- Pack thumbnails and a binary index can be added in a later format version if 100,000-asset
  packs need them (measure first).

## Alternatives considered

- **A plain folder:** many small files to list on every start and no single file to share; the
  app's file access is limited to pack files for safety.
- **SQLite with images as blobs:** a native dependency, large writes, not inspectable with
  standard tools.
- **A Godot PCK like DungeonDraft:** no tags or definitions of our own, and would suggest
  DungeonDraft compatibility it does not have.
