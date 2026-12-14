# The Lumencarta scene package (`.lcscene`)

One file holds a whole map as a Foundry VTT V14 scene, with one level per floor. Lumencarta writes
it (File → Export…, or `export_foundry_scene`); the Foundry module
[Lumencarta Importer](https://github.com/MrTheBino/lumencarta-importer) reads it. This page is the
agreement between the two projects. Why it looks like this:
[ADR-0020](adr/0020-floors-and-foundry-scene.md) and [ADR-0024](adr/0024-roofs.md).

## The file

A zip whose files are stored without compression, with UTF-8 names and valid CRC-32 checksums, at
most 4 GB (no zip64):

```text
scene.json             first in the zip
levels/0.webp          the lowest floor, opaque
levels/1.webp          the floors above, transparent where the floor below shows
levels/1-roofs.webp    the roofs of floor 1 with the text over them, only when it has any
```

## `scene.json`

```json
{
  "format": "lumencarta-scene",
  "formatVersion": 1,
  "lumencarta": "0.16.0",
  "scene": {}
}
```

| Field           | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `format`        | always `"lumencarta-scene"`                                            |
| `formatVersion` | whole number from 1; version of this page: **1**                       |
| `lumencarta`    | version of Lumencarta that wrote the file, for information only        |
| `scene`         | data for Foundry V14's `Scene.create`, complete except for image paths |

`scene` holds `name`, `width`, `height`, `padding`, `grid`, `tokenVision`, `environment`, `initialLevel`, `levels`,
`walls`, `lights` and `regions`. Field names and values are Foundry's own (measured in
[foundry-levels.md](behavior/foundry-levels.md)). There is at least one level.

- **Images:** `levels[].background.src` and `levels[].foreground.src` are a path in the zip, or
  `null` for no image.
- **IDs:** embedded documents have their final Foundry IDs (16 characters, `A–Z a–z 0–9`) and refer
  to each other with them, so an importer must keep them. The scene itself has no `_id`.

## What an importer does

1. Refuse the file before changing anything if it is damaged, has another `format`, a higher
   `formatVersion` than it knows, or names an image that is not in the zip.
2. Store the images and replace every `src` with the path Foundry serves.
3. Create the scene with a new `_id`, keeping all embedded IDs.

## Changing the format

- An additional field that older importers can ignore keeps the version.
- Anything an older importer would get wrong needs a new `formatVersion`. Release the importer that
  reads it **first**, then the Lumencarta that writes it.
- With a new version, write a new example package for the importer's tests
  (`test/fixtures/house.lcscene` there).
