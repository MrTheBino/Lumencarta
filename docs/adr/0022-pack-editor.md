# ADR-0022: Pack editor – draft model, writer, format additions

- **Status:** Accepted
- **Date:** 2026-12-10
- **Phase:** 14

## Context

Artists make Lumencarta packs (`.lcpack`, ADR-0018) in the app and share or sell them; existing
packs are opened, changed and saved as new versions (maintainer, 2026-12-10). No image editing.
Packs can hold 10,000 images and more, so neither the editor nor saving may hold all images in
memory. The webview has no file system of its own; the app's file access is limited (ADR-0018).
Maps find assets by pack ID and path, so IDs and paths are the compatibility contract of a pack.
Decided with the plan: IDs `author-pack`, fixed once saved (Q-098); name, ID, version, author and
licence required (Q-099); no signing yet (Q-100); MCP tools in this phase (Q-101).

## Decision

1. **Format additions in format 1.** `pack.json` gains optional `description`, `homepage`,
   `cover` (a path in the pack, `cover.png` or `cover.webp`) and `lumencarta` (the app version that
   wrote it). The reader already accepts unknown fields (`z.looseObject`), so older Lumencarta
   versions read such packs; no new format version.
2. **`PackDraft` in `packages/ddpack`** (pure TypeScript, no DOM, no file access): metadata, assets
   (pack path, kind and a source – a file the user chose, by its path on disk, or an entry of the
   opened pack, by its offset, size and CRC), tags, sets, wall and tileset definitions. Edits are
   small pure functions (`add`, `remove`, `rename`, `setKind`, `tag`, `untag`, `defineWall`, …)
   returning a new draft; the editor's undo keeps the previous drafts (a draft is small: it holds
   no image bytes). The draft never contains anything from a DungeonDraft pack: opening one is
   refused, and sources are only user files or entries of the opened `.lcpack`.
3. **`checkPack`** returns problems with a severity: errors block saving (missing required field,
   an ID that is not `lowercase-with-dashes`, duplicate paths, a file that is not PNG, WebP or
   JPEG, a wall definition without its texture), warnings do not (a wall without an end cap, very
   large images, no cover). **`diffPacks`** compares a draft with the pack it was opened from:
   added, removed, renamed and retagged assets, and whether the ID changed (refused once the pack
   was saved).
4. **`planPack`** turns a draft into the exact file list of the pack, in order: `pack.json` first,
   then generated files (`tags.json`, `data/…`), then the images sorted by path, each with its
   source. Writing is a separate step, so the same plan is written by Node (the
   `lumencarta-pack` CLI and the MCP server) and by Rust (the app), and a test checks that both give
   the same bytes.
5. **Writing in the app:** a Tauri command takes the plan and writes the zip itself: user files and
   old-pack entries are read in chunks by Rust (image bytes never pass through the webview),
   unchanged entries are copied byte for byte with their CRC, the file goes to `<name>.tmp` and is
   renamed when complete. It never overwrites the opened pack in place; saving to the same name
   replaces it only after the new file is complete. The fixed date of ADR-0018 keeps the output
   reproducible.
6. **The editor area** (`apps/desktop`): a top-bar switch between Map and Pack editor; the map stays
   open. Images are added through the file dialog or by drag and drop (the dropped paths grant read
   access). "Use on the map" registers the draft as a temporary pack whose images are read from
   their sources, so it can be tried before saving.
7. **MCP:** pack tools (`create_pack`, `open_pack`, `add_pack_assets`, `tag_pack_assets`,
   `check_pack`, `save_pack`) work on a draft held by the MCP server and write with the Node writer,
   in live and headless mode alike; the app's pack editor can open the result. No change to the
   live bridge.

## Consequences

- Image bytes are read once, when writing; the editor shows thumbnails through the existing cache.
- The zip layout exists in TypeScript and in Rust; the cross-check test keeps them equal.
- A pack's ID and asset paths are its contract with maps; the editor names every removed or
  renamed asset before saving a new version.
- Signing, per-asset metadata beyond DungeonDraft's and image editing are not part of this.
