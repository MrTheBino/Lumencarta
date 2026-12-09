# Phase 2 – DungeonDraft packs and asset browser: implementation plan

**Plan state:** done – accepted by the maintainer 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 2](ROADMAP.md#phase-2--dungeondraft-packs-and-asset-browser)
**Measurements:** [docs/behavior/dungeondraft-pack-format.md](../behavior/dungeondraft-pack-format.md)

## Goal

Purchased DungeonDraft packs can be loaded, searched and used on the map, from the editor and
from Claude via MCP.

## Done when (from the roadmap)

- [x] At least three real packs from different creators load without errors
      (`FA_Objects_B_v3.81`, `Skronts-Crypts`, `HellScape - Military`, Q-017).
- [x] An object asset can be dragged from the browser onto the map.
- [x] Tests with a self-made mini pack run without real packs.

Additional exit checks derived from CLAUDE.md and the measurements:

- [x] A pack with `allow_3rd_party_mapping_software_to_read: false` is refused with a clear
      message (Q-016); `PeaPu_Tokens_Cyberpunk_01_Policing` is the local negative test.
- [x] The PCK reader is fuzzed: corrupt input never crashes and always gives a clear error.
- [x] `pnpm test:packs` reads all 50 local packs without a crash and reports per pack.
- [x] Claude places an asset via MCP (`search_assets` → `place_asset`), live in the app.
- [x] Coverage ≥ 90 % in `ddpack`; execute and undo tests and MCP tools for the new commands.

### Performance targets for large packs

DungeonDraft is known to struggle with very large packs; Lumencarta should not. Targets, measured
on `FA_Objects_A_v3.52` (258,246 files) on the maintainer's machine and recorded in
`docs/behavior/` (proposals, adjusted by measurement with the maintainer's approval):

- [x] Catalog load, cold (first time): under 30 s, with visible progress. _(2.8 s; progress UI in P2-09)_
- [x] Catalog load, warm (index cache): under 1 s. _(0.70 s incl. catalog build)_
- [x] Memory for the catalog of all 50 local packs: under 500 MB. _(≈ 112 MB)_
- [x] Asset browser scrolls at 60 fps; thumbnails of a visible page appear within 0.5 s (warm).
      _(One thumbnail in the real app: 80 ms cold, 26 ms warm. Scrolling judged smooth by the
      maintainer with all 50 packs, 2026-12-09.)_

## Design

The decisions below are written down as ADR-0010 in task P2-01.

### Reading packs: TypeScript over byte ranges

- `packages/ddpack` parses PCK files in TypeScript (roadmap) through a small interface:

  ```ts
  interface ByteSource {
    readonly size: number;
    read(offset: number, length: number): Promise<Uint8Array>;
  }
  ```

  Node implements it with a file handle (MCP server, `test:packs`); the desktop app with a Rust
  command that returns raw bytes (`read_file_range`). `ddpack` stays headless and testable.

- The reader streams the file table and never loads a whole pack (largest pack: 258,246 files).
  Limits protect against corrupt input: file count and path lengths must fit the file size,
  offsets and sizes must lie inside the file. Every failure is a `PackError` with the pack file
  name and an actionable message.
- PCK format version 1 is supported (all 50 measured packs); other versions are refused clearly.

### Pack metadata (`packages/ddpack/src/pack/`)

- `pack.json`: `id`, `name`, `version`, `author`, permission flag. Missing or invalid fields give
  a clear error for that pack; other packs still load.
- Tags file: `tags` (tag → texture paths) and `sets` (set → tags). Parsed with a tolerant JSON
  reader that accepts trailing commas (measured in FA), CRLF and tabs.
- Asset kind from the texture folder: `objects`, `paths`, `patterns`, `terrain`, `portals`,
  `walls`, `tilesets`, `lights`, `roofs`, `materials`, `caves`. Wall and tileset definitions
  (`data/walls`, `data/tilesets`) are read and kept for phase 3 and 6.
- **Permission flag (Q-016):** `false` → the pack is refused with a message naming the pack and
  the creator's choice. Missing key → loaded. DungeonDraft itself treats a missing key as `false`
  ([measurement](../behavior/dungeondraft-map-and-scale.md)); the maintainer decided to load such
  packs anyway (Q-016).
- **Duplicate pack IDs:** the first pack file (by name) is loaded; the others are reported as
  duplicates and skipped.

### Catalog (`packages/ddpack/src/catalog/`)

- One entry per texture: pack ID, path, kind, tags, sets, display name (from the file name), and
  the footprint in cells when the name contains `NxM` (FA convention).
- Search: words in the display name and path, filters by kind, pack, tag and set; results paged.
- **Index cache:** the parsed catalog of a pack is cached as JSON, keyed by pack ID, version, file
  size and modification time. A warm start does not reparse the file table. Target (to be
  measured on `FA_Objects_A`, 258k files): cold load in seconds, warm load well under one second.

### Images: no full extraction, lazy thumbnail cache (Q-018)

The roadmap says "extract images once into a cache, with thumbnails". The measurement shows
11 GB in 50 packs; extracting everything would double that on disk. Proposal:

- Full images are read straight from the pack by byte range when needed (as fast as reading a
  cached file).
- Thumbnails are cached once: FA packs ship their own (`thumbnails/`); for all others the
  desktop app creates a thumbnail the first time it is shown and stores it in the cache.
- Cache directory: `$XDG_CACHE_HOME/lumencarta` (Linux), outside the repository; it can be
  deleted at any time.

### Settings

`$XDG_CONFIG_HOME/lumencarta/settings.json` holds `packsDir`. The app writes it (folder chooser);
the MCP server reads it. `LUMENCARTA_PACKS_DIR` overrides it for both (tests, `test:packs`).
Packs are only ever read (CLAUDE.md).

### Model: the first element kind, `asset` (Q-012)

```ts
interface AssetElement extends Element {
  readonly kind: 'asset';
  readonly pack: string; // pack ID
  readonly path: string; // texture path inside the pack, e.g. "textures/objects/…/Crate_1x1.webp"
  readonly x: number; // centre, map pixels
  readonly y: number;
  readonly rotation: number; // degrees, clockwise
  readonly scale: number; // 1 = authored size
}
```

- Registered as an element kind in the extension registry; validated by its schema when loaded.
- Assets are referenced by pack ID and path, never copied (CLAUDE.md rule 5).
- **File format version 2:** files may now contain asset elements. Version 1 files load through an
  identity migration (test included), as CLAUDE.md rule 4 requires.
- Commands (each with execute and undo tests and an MCP tool):

  | Command           | MCP tool         | Effect                                                             |
  | ----------------- | ---------------- | ------------------------------------------------------------------ |
  | `asset.place`     | `place_asset`    | Place an asset on a layer at a position (rotation, scale optional) |
  | `element.remove`  | `delete_element` | Remove an element (any kind)                                       |
  | `element.restore` | – (internal)     | Inverse of `element.remove`                                        |

  Moving, rotating and scaling placed objects with the mouse is phase 7 (roadmap).

### Asset size on the map (Q-019)

An asset is drawn at `image size × (cellSizePx / 256) × scale`. This follows from the measured
256 px per cell of FA assets. How DungeonDraft scales assets from creators with other image
sizes (e.g. 295×295 px) is not measured yet; the rule is isolated in one function so the
phase 5 comparison against DungeonDraft exports can correct it.

### Rendering (`packages/render`)

`AssetLayer` draws the asset elements of visible layers in order. Textures come through an
interface (`TextureProvider`) that the desktop app implements with `ddpack` and the Rust range
reader. A missing pack or texture shows a visible placeholder (never silent).

### Desktop UI

- **Pack folder:** chooser in a small settings dialog; loading progress; a pack report lists
  loaded, refused (Q-016), duplicate and broken packs with their messages.
- **Asset browser** (side panel): search box, filters for pack, kind, tag and set, a virtualised
  grid of thumbnails (only visible ones are loaded), the asset name and footprint on hover.
- **Active layer:** a selector in the top bar (floor and layer); placing uses this layer.
- **Drag and drop:** dragging a thumbnail onto the map places the asset at the drop point
  (snapped when snapping is on) as one undo step.

### MCP

| Tool / resource                 | Effect                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `list_packs`                    | Packs with ID, name, author, version, asset counts, status (loaded, refused, duplicate, error) |
| `search_assets`                 | Query plus filters (kind, pack, tag, set), paged; returns pack ID, path, kind, tags, footprint |
| `place_asset`                   | Generated from the `asset.place` command                                                       |
| `delete_element`                | Generated from the `element.remove` command                                                    |
| resource `lumencarta://catalog` | Summary: packs, kinds, tags and sets with counts                                               |

The MCP server builds its own catalog from the pack folder (settings or `LUMENCARTA_PACKS_DIR`)
in both modes; placing goes through the session as before, so it is live in the app.

## Tasks

| ID    | Task                                                                                                           | Depends on          |
| ----- | -------------------------------------------------------------------------------------------------------------- | ------------------- |
| P2-01 | ADR-0010 pack access (byte ranges, no full extraction, caches, permission flag, settings)                      | –                   |
| P2-02 | PCK reader over `ByteSource`, limits, `PackError`; Node `ByteSource`                                           | P2-01               |
| P2-03 | Mini pack builder (test utility), fixtures, fuzz tests for the reader                                          | P2-02               |
| P2-04 | Pack metadata: `pack.json`, tolerant tags parser, kinds, wall/tileset definitions, permission flag, duplicates | P2-02               |
| P2-05 | Catalog: entries, search and filters, index cache, measurement on FA                                           | P2-04               |
| P2-06 | `pnpm test:packs`: all local packs, the three acceptance packs, the refused pack                               | P2-05               |
| P2-07 | Asset element kind, file format v2 with migration test, `asset.place`, `element.remove`/`restore`              | –                   |
| P2-08 | `AssetLayer` in render with `TextureProvider`, size rule, placeholder                                          | P2-07               |
| P2-09 | Desktop: settings, Rust range reader and cache commands, catalog loading, pack report                          | P2-05               |
| P2-10 | Desktop: asset browser, active layer selector, drag and drop placing                                           | P2-08, P2-09        |
| P2-11 | MCP: `list_packs`, `search_assets`, catalog resource, `place_asset`, `delete_element`                          | P2-05, P2-07        |
| P2-12 | Screenshot and e2e tests with the mini pack (browser, drop, rendered asset)                                    | P2-10               |
| P2-13 | Acceptance: three real packs, drag and drop, Claude places via MCP live; measurements                          | P2-06, P2-11, P2-12 |

### Tests per task (summary)

- P2-02/P2-03: reader against packs built by the mini pack builder; fuzzing with fast-check
  (random bytes, truncated files, flipped bytes, huge counts and lengths): only `PackError`, no
  hang, no out-of-range reads. The builder is checked against a hand-made byte fixture so reader
  and builder cannot share a mistake.
- P2-04: tags with trailing commas, CRLF, missing files, permission flag `false`/missing,
  duplicate IDs.
- P2-05: search ranking and filters on the mini pack; index cache round trip and invalidation.
- P2-07: execute and undo tests, property tests extended with asset placement and removal,
  v1 → v2 migration test, new reference file `v2-example.lumencarta` (maintainer approval).
- P2-12: screenshot of a placed mini-pack asset (reference images need maintainer approval).

## Risks

| Risk                                                     | Handling                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| FA pack with 258k files is slow to index                 | Streaming table read, index cache; measured in P2-05               |
| Many thumbnails at once                                  | Virtualised grid, lazy thumbnail creation, cache                   |
| Asset size for non-FA packs may differ from DungeonDraft | One isolated size rule; corrected in phase 5 by comparison (Q-019) |
| Binary IPC for images between Rust and the webview       | Tauri raw binary responses; measure load time per thumbnail page   |

## Open questions for this phase

- **Q-018:** read images from the packs by byte range and cache only thumbnails, instead of
  extracting all images (deviation from the roadmap wording). Recommended: yes.
- **Q-019:** draw assets at `image size × cellSizePx / 256 × scale` until a DungeonDraft
  comparison says otherwise. Recommended: yes; measure in phase 5 at the latest, or earlier if
  the maintainer exports a test map from DungeonDraft.

## Out of scope

Walls, rooms and terrain from packs (phases 3 and 6), moving and transforming objects with the
mouse (phase 7), lights (phase 8), Windows and macOS (Q-010).

## Implementation notes

Recorded during implementation (2026-12-09).

- **Real app check:** `LUMENCARTA_SMOKE=1` now runs a start-up self-test: it reports the packs,
  makes one thumbnail and draws one placed asset, then exits. With the maintainer's 50 packs:
  48 loaded, 1 refused, 1 duplicate, 174,466 assets; app start to exit 4.1 s cold, 1.5 s warm.
- **Svelte 5:** do not name a `$state` variable `set` and use it in an object shorthand
  (`{ set }`): the asset browser's set filter silently did nothing until the variable was renamed.
- **WebKitGTK** cannot encode WebP from a canvas; thumbnails are stored in whatever format the
  browser produced (PNG in the app) and shown without a fixed MIME type.
- **Tauri:** `dragDropEnabled: false` on the window, so HTML drag and drop from the asset browser
  reaches the map (the native file drop would otherwise intercept it).
- **Shared index cache:** the app and the MCP server use the same cache file names
  (SHA-256 of the key) in `$XDG_CACHE_HOME/lumencarta/index`.
