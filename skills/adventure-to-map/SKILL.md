---
name: adventure-to-map
description: Turn the room descriptions of an adventure module (keyed locations like "1. Entrance", "2. Guard room") into a Lumencarta battle map through MCP - rooms with the stated sizes, connections, contents, light and notes - and check it with render_preview. Use when the user gives an adventure text, a dungeon key or a list of rooms to map.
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
- Traps and hidden things: place an object only if players should see it; otherwise list them in
  your report to the user (the map image is for the players).

## 5. Check against the key

- `render_preview` of the whole map, then `region` per room: does each room have its size, exits,
  contents and light from the text? Fix differences.
- Layer names help the game master: put objects on a layer named after the area if useful
  (`add_layer`, `rename_layer`).
- `save_map`; `export_dd2vtt` for Foundry.
- Report: which rooms you built, what you assumed (sizes, positions), what you could not place
  (missing objects), and the hidden things (traps, secret doors) with their room numbers.
