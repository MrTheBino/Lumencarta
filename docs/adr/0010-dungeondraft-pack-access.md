# ADR-0010: Access to DungeonDraft packs

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 2

## Context

DungeonDraft packs are Godot PCK files (format 1). The maintainer's 50 packs hold 11 GB; one pack
has 258,246 files ([measurement](../behavior/dungeondraft-pack-format.md)). Packs are read-only
and must never be re-packed or copied into the repository (CLAUDE.md). The core must stay
headless; the desktop app, the MCP server and local tests all need the catalog.

## Decision

1. **TypeScript reader over byte ranges.** `packages/ddpack` parses packs through
   `ByteSource { size; read(offset, length) }`. Node implements it with a file handle; the desktop
   app with a Rust command that returns raw bytes. The reader streams the file table, checks every
   length and offset against the file size, and reports problems as `PackError`.
2. **No full extraction (Q-018).** Full images are read from the pack when needed. Only
   thumbnails and a catalog index per pack are cached, in `$XDG_CACHE_HOME/lumencarta` (Linux).
   The cache can be deleted at any time; the index is keyed by pack ID, version, file size and
   modification time.
3. **Tolerant metadata.** Tags and definition files are parsed with a JSON reader that accepts
   trailing commas, CRLF and tabs, as DungeonDraft does. A broken pack never prevents other packs
   from loading; each pack gets a status (loaded, refused, duplicate, error) with a message.
4. **Permission flag (Q-016).** A pack with `allow_3rd_party_mapping_software_to_read: false` is
   refused. A pack without the key is loaded (maintainer decision, although DungeonDraft itself
   reads a missing key as `false`).
5. **Settings.** `packsDir` lives in `$XDG_CONFIG_HOME/lumencarta/settings.json`, shared by the
   app and the MCP server; `LUMENCARTA_PACKS_DIR` overrides it.
6. **Asset size (Q-019).** An asset is drawn at `image size × cellSizePx / 256 × scale`, as
   measured in DungeonDraft ([measurement](../behavior/dungeondraft-map-and-scale.md)).

## Consequences

- Large packs cost an index once, then load quickly; memory holds the index, not the images.
- Rendering depends on reading byte ranges quickly from the app's Rust side.
- A future Lumencarta pack format (roadmap phase 9) can reuse the catalog and the caches.

## Alternatives considered

- **Extract all images once:** simple to serve, but doubles 11 GB on disk and takes long.
- **Reader in Rust:** faster parsing, but duplicates logic between the app and the Node MCP server;
  may be revisited if measurements demand it (roadmap, ADR-0002).
