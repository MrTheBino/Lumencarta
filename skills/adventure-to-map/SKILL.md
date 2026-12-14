---
name: adventure-to-map
description: Turn the room descriptions of an adventure module (keyed locations like "1. Entrance", "2. Guard room") into a Lumencarta battle map through MCP - rooms with the stated sizes, connections, contents, light and notes - and check it with render_preview. Also rebuilds a map from a picture of it. Use when the user gives an adventure text, a dungeon key, a list of rooms or a picture of a map to rebuild.
---

# Adventure to map

Adventures describe locations as a key: numbered rooms with size, exits, contents and what
happens there. Turn the key into a map that matches it, using the Lumencarta MCP tools. Follow
the skill `dungeon-design` for good design; this skill is about staying true to the text.

## 1. Read the key into a list

For every location write down (for yourself):

- number and name; size (convert feet: 5 ft = 1 cell; "30 by 20 feet" = 6 × 4 cells);
- exits: which room, which wall (north = up), door, secret door, window, open archway;
- contents: furniture, features (pool, pit, altar), creatures' places, traps, treasure;
- light: "lit by torches", "dark", "a brazier", "sunlight through the windows".

Unknown sizes: choose from the room's purpose (see `dungeon-design`). Note what you assumed.

## From a picture

When the user has a picture of the map (a file on this computer), work from it instead of guessing:

1. Look at the picture. Measure its grid: how many pixels one cell has (count cells over a long
   distance) and where the first grid corner lies. Without a grid, use a known size (a door is about
   1 cell wide).
2. `create_map` with the picture's size in cells, then `set_tracing_image` with `path`, `width` =
   picture width / pixels per cell, `x` and `y` = −corner / pixels per cell. The answer gives the
   picture's size and the pixels per cell as they are now.
3. Check the fit with `render_preview` `tracing` "only" and a `region` at each corner of the map: the
   picture's grid lines must lie on the region's edges. Correct `width` first, then `x` and `y`.
4. Build region by region. For each one, look at the same `region` once with `tracing` "only" and once
   without: compare walls, doors, paths and objects. `tracing` "over" shows both on top of each other.
5. The picture is not part of the map and is never exported unless the user asks for it. Do not rebuild
   its drawings one to one: use the objects and textures of Lumencarta.

## 2. Place the rooms

- Sketch positions from the exits: rooms that connect lie next to each other on that side, with a
  corridor if the text has one. Keep the order of the key readable (1 near the entrance).
- `create_map` large enough, then `add_room` for each location in cells, one by one, in the order
  of the key. Use rectangles for built rooms, `ellipse` or `polygon` for round or odd ones, and
  `generate_cave` in a region for natural caves.
- Corridors as narrow rooms (`add_room`, 1–2 cells wide) that touch both rooms; they merge.

## 3. Connections

- Doors: `place_door` with `near` at the wall between two rooms. Secret doors:
  `place_door` with `portal` "secret-door" (players do not see them on the exported map; in the
  editor they are marked). Windows: `place_window`. Archways: leave the rooms merged, no door.
- Locked or open doors: `set_portal_state` (state "locked", "open").

## 4. Contents and light

- `apply_style` for the place's character (crypt, tavern, cave, castle), then the contents of each
  room: `search_assets` for the named objects, `place_asset` at sensible spots (x, y in map
  pixels: cell × 256 + 128). Water and pits: `add_water`, `subtract_room` (a hole).
- Light as the text says: `add_light` for each light source (torch, brazier, candles), the
  ambient light with `set_lighting` ("dark" places low, outdoor day "ffffff").
- Numbers: one `add_text` per location with the number of the key ("cinzel", bold, size about 1), in a free
  spot of the room, so the map can be used with the text.
- Traps and hidden things: place an object only if players should see it. What only the game master may
  know goes into a short note beside the room with `audience` "gm" (`box` {}, size 0.4, `width` 5): the
  number and the few words needed at the table, in your own words, not the whole paragraph of the adventure.
  Exports leave these notes out; `render_preview` with `gmTexts` true shows them.

## 5. Check against the key

- `render_preview` of the whole map, then `region` per room: does each room have its size, exits,
  contents and light from the text? Fix differences.
- Layer names help the game master: put objects on a layer named after the area if useful
  (`add_layer`, `rename_layer`).
- `save_map`; `export_dd2vtt` for Foundry. If the user wants a map for the game master, export a second file
  with `gmTexts` true.
- Report: which rooms you built, what you assumed (sizes, positions), what you could not place
  (missing objects), and the hidden things (traps, secret doors) with their room numbers.
