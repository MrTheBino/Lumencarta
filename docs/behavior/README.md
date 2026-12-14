# Measured behaviour

How DungeonDraft, Foundry VTT and our own platform targets actually behave, measured, not
assumed. CLAUDE.md: "Never guess. If you do not know how DungeonDraft or Foundry behaves, say so,
measure it, and document it here before implementing."

One file per topic, named `<system>-<topic>.md`, e.g. `dungeondraft-wall-mitre.md`,
`foundry-dd2vtt-portals.md`, `perf-linux-webkitgtk.md`. Copy [TEMPLATE.md](TEMPLATE.md).

Never commit purchased pack content or images extracted from it. Describe the asset by pack name
and path; screenshots of our own test maps are fine.

| File                                                           | Topic                                                                                    | Phase |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----- |
| [perf-linux-webkitgtk.md](perf-linux-webkitgtk.md)             | WebGL performance with many sprites on WebKitGTK; PixiJS and CSP                         | 0     |
| [dungeondraft-pack-format.md](dungeondraft-pack-format.md)     | Pack container, metadata, deviations, permission flag, 256 px per cell                   | 2     |
| [dungeondraft-map-and-scale.md](dungeondraft-map-and-scale.md) | Map file structure, 256 px per cell export, object size, permission flag in the manifest | 2, 5  |
| [perf-pack-catalog.md](perf-pack-catalog.md)                   | Catalog load, memory and search times on 50 packs                                        | 2     |
| [dungeondraft-walls.md](dungeondraft-walls.md)                 | Wall storage, thickness, texture scale, corners, circles, floor tiles                    | 3, 5  |
| [dungeondraft-portals.md](dungeondraft-portals.md)             | Portal storage, wall gap, drawing; no portals on round walls                             | 4, 5  |
| [dungeondraft-dd2vtt.md](dungeondraft-dd2vtt.md)               | dd2vtt format: walls cut at portals, portals with bounds, windows as portals             | 5     |
| [dungeondraft-terrain.md](dungeondraft-terrain.md)             | Terrain splat, blending, paths                                                           | 6     |
| [perf-terrain-brush.md](perf-terrain-brush.md)                 | Terrain brush at 60 fps on a 40 × 40 map (WebKitGTK)                                     | 6     |
| [dungeondraft-water.md](dungeondraft-water.md)                 | Water tree, deep/shallow gradient, shoreline                                             | 6     |
| [dungeondraft-shadows.md](dungeondraft-shadows.md)             | Shadows are our own design (maintainer)                                                  | 7     |
| [dungeondraft-objects.md](dungeondraft-objects.md)             | Object rotation sign, tint of mask images                                                | 7     |
| [perf-objects.md](perf-objects.md)                             | 5,000 objects with shadows (WebKitGTK)                                                   | 7     |
| [dungeondraft-lights.md](dungeondraft-lights.md)               | Light storage (image measurement pending)                                                | 8     |
| [foundry-lights.md](foundry-lights.md)                         | How the dd2vtt importer turns lights into Foundry lights                                 | 8     |
| [foundry-levels.md](foundry-levels.md)                         | Foundry V14 scene levels: levels, images, walls, lights, stairs and floor regions        | 12    |
| [one-page-dungeon.md](one-page-dungeon.md)                     | JSON files of Watabou's One Page Dungeon: floor, door types, water                       | 20    |
| [text-rendering.md](text-rendering.md)                         | Text in Chromium and WebKitGTK: line breaks, speed, largest size                         | 20    |
