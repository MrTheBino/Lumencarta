# ADR-0013: Export architecture (image and dd2vtt)

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 5

## Context

Phase 5 exports the map as an image (PNG, WebP) and as Universal VTT (`.dd2vtt`) for Foundry V14.
The map image needs WebGL, so it can only be rendered in the app until phase 9 (Q-027). Walls and
doors in the dd2vtt file must sit exactly on the image. DungeonDraft's export is measured in
[dungeondraft-dd2vtt.md](../behavior/dungeondraft-dd2vtt.md).

## Decision

1. **dd2vtt content is pure** (`packages/export`, `toDd2vtt`): it takes the map, a floor and the
   finished PNG bytes and writes walls and portals in cells, six decimals, keys in DungeonDraft's
   order. It runs in Node without a window.
2. **One cutting function** (`cutHostLine` in `packages/core`) cuts walls at portals and gives the
   portal chords. The renderer and the exporter both use it, so the image and the exported walls
   cannot disagree.
3. **What is exported:** the visible layers of one floor (dd2vtt has no levels; the image shows only
   visible layers). Doors and windows become portals (windows as in DungeonDraft); secret doors
   stay walls (Q-026). A portal's `position` is the middle of its chord, `bounds` are its two cut
   points in the wall's direction, `closed` is false only for open doors. Lights follow in phase 8.
4. **Image rendering goes through an interface:** the app renders the map in tiles no larger than
   the GPU allows and hands them to the Rust shell, which streams them into the PNG or WebP file
   (P5-06). Without the editor, the hidden render mode renders (ADR-0017).
5. **MCP export works in live mode only** until phase 9 and says so otherwise (Q-027).

## Consequences

- dd2vtt logic is tested in Node, including an exact comparison with DungeonDraft's own export of
  the same room and a stored reference file.
- Large maps do not depend on the maximum texture size or the webview's memory.
- Windows open like doors in Foundry until the own Foundry module (phase 11/12) adds a real
  window type.

## Alternatives considered

- **Render the full map into one texture:** fails above the GPU's maximum texture size (often
  8192 or 16384 px) and keeps the whole image in webview memory.
- **Stitch tiles in TypeScript:** works but holds the full image in the webview; Rust can stream
  rows to disk.
- **Separate wall cutting in the exporter:** two implementations could drift apart.

## Addition (2026-12-13, Q-175): WebP with loss

WebP images, also those in a Foundry scene, are written with a quality from 1 to 100, 90 by default, or
"lossless". Until then they were always without loss.

- **Encoder:** libwebp through the crate `webp` (C code, linked in); `image-webp` stays for "lossless". The
  web view's own encoder would differ between systems.
- **Settings:** method 2 and sharp colour conversion. Method 4 gave 4 % smaller files but took 23 s instead
  of 6 s for a very detailed map of 9728 × 6528 px. Alpha is always exact.
- **Limit of the format:** lossy WebP holds at most 512 KB of block headers. The same detail at quality 90
  fits up to 12288 × 12288 px; at 16383 × 16383 px it did not, with any setting. The writer tries a sparing
  setting once more and then says what to do.
- **Size** (quality 90, against lossless): 14.3 → 1.9 MB and 7.1 → 0.9 MB for two maps, 80.6 → 17.7 MB for the
  very detailed one; a scene of three floors 20.9 → 2.5 MB. By eye, 90 is hard to tell from the original;
  at 75 fine lines in dark areas blur.
- Writing the file no longer runs on the app's main thread.
