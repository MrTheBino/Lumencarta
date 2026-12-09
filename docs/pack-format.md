# Making a Lumencarta pack

A Lumencarta pack (`.lcpack`) holds your own or freely licensed assets for Lumencarta. Decision:
[ADR-0018](adr/0018-lumencarta-pack-format.md).

## Folder layout

```text
my-pack/
  pack.json
  tags.json                      (optional)
  textures/
    objects/barrel_1x1.png       (_1x1: footprint in cells, optional)
    objects/table_long_3x1.webp
    terrain/moss.png
    walls/brick.png
    tilesets/flagstones.png
    paths/river.png
    portals/door_oak.png
    lights/lantern.png
  data/
    walls/brick.json             (optional: {"path": "textures/walls/brick.png"})
    tilesets/flagstones.json     (optional: {"path": "textures/tilesets/flagstones.png", "name": "Flagstones"})
```

`pack.json`:

```json
{
  "format": "lumencarta-pack",
  "formatVersion": 1,
  "id": "mypack01",
  "name": "My Pack",
  "version": "1.0",
  "author": "Your name",
  "license": "CC0-1.0"
}
```

The `id` must be unique among all packs; maps refer to assets by pack ID and path, so keep both
stable between versions. Images are PNG, WebP or JPEG at 256 pixels per grid cell.

`tags.json` groups assets for the browser:

```json
{
  "tags": {
    "Furniture": ["textures/objects/barrel_1x1.png", "textures/objects/table_long_3x1.webp"]
  },
  "sets": { "Tavern": ["Furniture"] }
}
```

## Build

```bash
pnpm lumencarta-pack build my-pack my-pack.lcpack
```

Put the `.lcpack` into your pack folder (the same folder as your DungeonDraft packs). Lumencarta
loads it on the next start or with "Reload" in the packs panel.
