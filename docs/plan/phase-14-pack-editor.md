# Phase 14 – Pack editor: implementation plan

**Plan state:** approved (maintainer, 2026-12-10; Q-098 to Q-102: recommendations accepted).

## Goal

Artists and map makers make their own Lumencarta packs (`.lcpack`, ADR-0018) inside the app, and
share or sell them: create a pack, add images, sort them into kinds, tags and sets, define walls
and floor patterns, check the pack, and save a file that others load like any pack. Existing
`.lcpack` files can be opened, changed and saved as a new version.

Decided with the maintainer (2026-12-10): both new packs and editing existing ones; packs are made
to be shared or sold (artists); **no image editing** (images come finished); the editor is **its own
area** of the app, beside the map editor.

## Done when

- [x] An artist makes a pack in the app from a folder of images – objects, a wall with its end cap,
      a floor pattern, tags and sets, author, licence, cover – saves it, and the pack loads in
      another Lumencarta (another machine or a clean profile) with every asset in the browser and
      usable on a map (maintainer).
- [x] An existing pack opened, changed (assets added, renamed, removed, retagged) and saved as a
      new version keeps every unchanged image byte for byte; maps made with the old version still
      find every asset that was not removed, and the editor named the removed ones before saving.
- [x] A pack of 10,000 images opens in the editor in a few seconds and saves without holding all
      images in memory.

Additional exit checks derived from CLAUDE.md:

- [x] DungeonDraft packs cannot be opened in the editor, and nothing from them can be copied into a
      Lumencarta pack (CLAUDE.md: packs are read-only, never converted).
- [x] Every new command: execute and undo tests; MCP tools as decided in Q-101; screenshot tests
      for the editor's views.
- [x] Coverage of at least 90 % in `ddpack`; the zip writer and the pack model have property tests
      (written packs read back to the same content).

**Checked at the acceptance (2026-12-11):**

- The 10,000-image pack was measured then: it opens in the pack editor and shows its first grid
  page in 321 ms. The E2E test in `pack-editor.spec.ts` stays, with 5 s as "a few seconds".
- Saving copies each image in chunks from the opened file (`pack_write.rs`) and never holds all
  images.

## What is known

- **The format exists** (ADR-0018): a zip without compression; `pack.json` (`format`,
  `formatVersion: 1`, `id`, `name`, `version`, `author`, `license`), images under
  `textures/<kind>/…` (objects, terrain, walls, portals, paths, lights, tilesets, …), optional
  `tags.json` (tags and sets), `data/walls/*.json`, `data/tilesets/*.json`. Footprints come from
  `_WxH` in file names. The zip directory is the index; images are read in place.
- **Building exists only on the command line:** `pnpm lumencarta-pack build <folder>` (Node,
  `packages/ddpack/src/node/lcpack-build.ts`), one file at a time, temp file then rename.
- **`pack.json` is read leniently** (`z.looseObject`): new optional fields can be added without a new
  format version, and older Lumencarta versions still read packs that have them.
- **Maps reference assets by pack ID and path** (CLAUDE.md rule 5). Renaming or removing an asset
  in a new pack version makes maps that use it show the visible placeholder; changing a pack's ID
  makes every asset missing.
- The app's file access is limited to pack files (ADR-0018); the editor needs to read the images
  the user adds and write the new pack, through the file dialog.

## Design

### A. Format additions (format 1, optional fields)

- `pack.json` gains optional `description`, `homepage` (the artist's page or shop), `cover`
  (`cover.webp` or `cover.png` in the pack, shown in the packs panel) and `lumencarta` (the
  Lumencarta version it was made with). Older apps ignore them.
- Licence: free text as today, plus the editor's suggestions (all rights reserved / for personal
  use, CC BY 4.0, CC BY-NC 4.0, CC0). Required before saving a pack to share (Q-099).
- Per asset nothing new beyond DungeonDraft's (kind by folder, footprint in the name, tags, sets).

### B. Pack model and writer (`packages/ddpack`)

- **`PackDraft`** (pure, no DOM): the pack being edited – metadata, the list of assets (path, kind,
  source: a file chosen by the user or an entry of the opened pack), tags, sets, wall and tileset
  definitions. Commands on the draft (add, remove, rename, move to a kind, tag, untag, define a
  wall, …) with undo, like the map's commands, in the editor's own history.
- **`checkPack`**: problems before saving, each with a clear message: no licence or author, an ID
  that is not `lowercase-with-dashes`, duplicate paths, images that are not PNG/WebP/JPEG, an
  unreadable image, a wall without its end cap where one is expected, a footprint name that does
  not parse, very large images (warning). Errors block saving; warnings do not.
- **`diffPacks`**: what a new version changes against the opened one (added, removed, renamed,
  retagged); removed and renamed assets are listed before saving ("maps that use these will show
  placeholders").
- **Streaming writer**: the existing zip writer, writing one file at a time; unchanged assets of
  an opened pack are copied byte for byte from their offsets in the old file. The same files give
  the same pack (fixed date, ADR-0018).
- In the app the writer streams through a Tauri command (like the image export, ADR-0013) to a
  temporary file renamed when complete; it never overwrites the opened pack in place.

### C. The editor (`apps/desktop`, its own area)

- A switch in the top bar between **Map** and **Pack editor**; the map stays open meanwhile.
- **Pack editor:** a header with the pack's name, ID, version, author, licence, homepage,
  description and cover; on the left the kinds (objects, walls, floors, terrain, paths, doors and
  windows, lights) with counts; in the middle a grid of thumbnails (search, multi-select,
  drag & drop of files and folders from the system into a kind); on the right the details of the
  selection: name, footprint, tags, sets; for walls the end cap; for floor patterns a tiled
  preview.
- **Check and save:** a list of problems (click to go to the asset); Save as… writes a new file;
  the version number is raised on request (patch, minor, major).
- **Try it:** "Use on the map" loads the draft as a temporary pack into the map editor, so the
  artist sees walls, floors and objects on a map before saving.
- DungeonDraft packs are not offered in the editor's open dialog and are refused with a message
  ("DungeonDraft packs are read-only in Lumencarta"); there is no way to copy an asset of a loaded
  pack into a draft.

### D. Sharing and selling

- A saved `.lcpack` is one file to share or sell anywhere (an artist's shop, itch.io, Patreon);
  Lumencarta neither sells nor checks purchases and has no copy protection (it is open source, like
  DungeonDraft packs are plain files). The licence and homepage in the pack say what is allowed and
  where it comes from.
- Installing a pack: the existing pack folder, plus "Add pack…" in the packs panel that copies a
  chosen `.lcpack` into it.

### E. MCP (Q-101)

- `create_pack`, `add_pack_assets` (files and kind), `tag_pack_assets`, `check_pack`, `save_pack`
  on the draft open in the pack editor – so Claude can sort a folder of an artist's images into a
  pack. Read-only listing of loaded packs exists already.

### Notes from the implementation (P14-01 to P14-03)

- ADR-0022. `packages/ddpack/src/draft/`: `PackDraft` with pure edits (add files into kinds with
  unique names, rename, move between kinds, remove – references in tags, definitions and the
  cover follow), `checkPack` (errors and warnings, each naming its asset), `diffPacks` (added,
  removed, renamed by the same source, retagged, ID changed), `planPack` (pack.json, tags.json,
  definitions, then assets), `openPackDraft` (an `.lcpack` with every file's place in it as its
  source; DungeonDraft packs refused). `writePackPlan` (Node) writes a plan file by file to a
  temporary file and renames it, copying entries of the opened pack byte for byte.
- Found by the tests: sorting with `localeCompare` made the file order depend on the language
  setting (and differ from Rust's byte order); `planPack` and `diffPacks` sort by code units now.

- P14-04: `pack_write.rs` writes a plan like `zip.ts` (stored, fixed date, zip64), reading user
  files and opened-pack entries in 1 MiB chunks (once for the CRC, once to copy), through a temporary
  file. Commands `pack_write` and `list_image_files`. Node and Rust write the same bytes for the same
  plan: both tests assert the same SHA-256 (`plan-cross-check.test.ts`, `same_bytes_as_typescript`).

- P14-05: the pack editor area (`PackEditorArea.svelte`, state `pack-editor.svelte.ts`, file
  access through `PackHost`: Tauri dialogs and commands in the app – `file_size`, `read_file_range`,
  `list_image_files`, `pack_write` –, files in memory in the browser build for tests). Map | Pack
  editor switch in the top bar; map shortcuts are off in the pack editor. Drafts are raw state
  (immutable; identity tells unsaved changes and undo steps). The grid shows 200 images at a time.
  Files dropped from the system go into the kind shown.
- Found on the way: the light map destroyed its glow texture before the filter that still bound
  it (PixiJS warning); fixed by destroying the filter first.

- P14-06: Save checks first; a new version of an opened pack that removes or renames assets, or
  keeps its version number, asks before saving (with the lists, and "Raise to the next version and
  save"); after saving the saved pack is the new base. Version buttons (+.1, +.1.0, +1). "Try on the
  map" writes the draft to a temporary pack (the same writer) and loads it into the map editor for
  the session (`PackService.addTemporary`: used on every map, over a folder pack of that ID). "Add
  pack…" in the Packs panel copies an `.lcpack` into the pack folder (`install_pack`, asks before
  replacing); DungeonDraft packs are not copied. The browser build's memory host builds real pack
  bytes, so tests open, try and reopen what they saved.
- Found by the tests: "Raise to the next version and save" raised the version but asked again
  (the save was not marked as confirmed).

- P14-07: `PackSession` and `packTools` in the MCP server: `create_pack`, `open_pack`, `get_pack`,
  `set_pack_info`, `add_pack_assets`, `remove_pack_assets`, `tag_pack_assets`, `set_pack_set`,
  `define_pack_wall`, `define_pack_floor`, `check_pack`, `save_pack` – the same rules as the app
  (errors block saving; removed or renamed assets and an unchanged version answer
  `needs_confirmation`; the ID of an opened pack stays; DungeonDraft packs refused). Skill
  `make-a-pack`. Tests run the whole flow on real files.

## Tasks

| ID     | Task                                                                     | Depends on |
| ------ | ------------------------------------------------------------------------ | ---------- |
| P14-01 | ADR-0022: pack editor, draft model, writer, format additions             | approval   |
| P14-02 | ddpack: `PackDraft` with commands and undo, `checkPack`, `diffPacks`     | P14-01     |
| P14-03 | ddpack: streaming writer that copies unchanged entries; property tests   | P14-01     |
| P14-04 | Rust: pack write command (stream to a temp file, rename), file dialogs   | P14-03     |
| P14-05 | Desktop: the pack editor area (header, kinds, grid, details, drop)       | P14-02     |
| P14-06 | Desktop: check, diff, save, version, "Use on the map", "Add pack…"       | P14-04, 05 |
| P14-07 | MCP tools and a skill `make-a-pack`                                      | P14-02, 06 |
| P14-08 | Acceptance: an artist's pack made, shared, loaded elsewhere (maintainer) | all        |

## Questions

- Q-098: how pack IDs are formed for sharing.
- Q-099: what a shared pack must have before it can be saved.
- Q-100: signing packs (proof of the author).
- Q-101: MCP tools for packs now or later.
- Q-102: order of the phases.

## Out of scope

- Image editing (cropping, scaling, colour masks) – decided by the maintainer.
- A shop, licence keys, purchase checks, copy protection.
- Converting DungeonDraft packs or copying from them (CLAUDE.md).
- Per-asset metadata beyond DungeonDraft's (default scale, light blocking, colourable).
