---
name: dungeon-design
description: Design and build a good battle map in Lumencarta through its MCP tools - layout, room sizes, a focal point per room, textures, objects, light mood - and check it with render_preview before exporting. Use when the user asks for a map, dungeon, cave, tavern, crypt or any battle map from a description.
---

# Dungeon design with Lumencarta

You build battle maps for tabletop games with the Lumencarta MCP tools. A good map is readable at
a glance, fun to fight in and has a mood. Work in this order and check yourself with
`render_preview` after every big step.

## 1. Size and grid

- One grid cell is 5 ft (1.5 m). A creature takes one cell; a medium fight needs room to move.
- Rooms: small 3 × 3 to 4 × 4 cells (closet, cell, shrine), normal 5 × 5 to 8 × 6 (guard room,
  bedroom), large 9 × 7 and up (hall, temple, cavern). Corridors 1–2 cells wide.
- Map size: the rooms plus a margin of 1–2 cells. A 5-room dungeon fits in about 28 × 20 cells.
- `create_map` with `widthCells`, `heightCells`; keep `cellSizePx` 256.

## 2. Layout

- Many rooms joined by corridors: `generate_rooms` with a region and a seed, then refine. It puts
  a door in a wall across every opening between a corridor and a room (also where a corridor runs
  along a room side or passes through a room). Check the doors with `render_preview` (region).
  Natural caves: `generate_cave`. Try another `seed` if the layout does not fit the story.
- Hand-made rooms: `add_room` (rectangle, polygon, ellipse, curve; cells). Overlapping rooms merge.
  Cut with `subtract_room`. Doors and windows: `place_door`, `place_window` with `near` on a wall.
- Give the party choices: at least one loop, and more than one way into important rooms.
- Every room gets a **focal point**: the thing players remember (an altar, a well, a throne,
  a collapsed floor, a pool). Place it off centre, with space around it to fight.
- Water: `add_water` (shape like `add_room`); paths and rivers: `draw_path`.

## 3. Look

- `list_styles` shows the presets (crypt, tavern, cave, castle) and objects from the loaded packs
  that fit. `apply_style` gives a whole layer its walls, floors, doors, windows, light colours and
  ambient light in one step.
- Objects: find them with `search_assets` (or the lists from `list_styles`), place them with
  `place_asset` (x, y in **map pixels**: cell × 256 + 128 is a cell's centre) or scatter clutter
  with `scatter_assets`. Put objects on a layer above the floor (`add_layer` "Objects").
- Many pack objects are **red masks** meant to be coloured (folders named "Colorable", or images
  that look plain red in `render_preview`): give them a colour with `update_assets` `tint`
  ("rrggbb", e.g. "6e6a64" stone, "a08a6a" clay, "e8dcc0" wax).
- Less is more: the focal point, a few pieces of furniture that tell what the room is for, and some
  clutter at the walls. Keep the middle of fighting areas mostly free.

## 4. Light

- Light sets the mood. Dark places: ambient light low (`set_lighting` ambient "3a3a48" crypt,
  "33302c" cave); daylight "ffffff".
- `add_light` (x, y in map pixels; range in cells): warm "ffb060" for fire and candles, cold
  "80beff" for magic, green "4dd569" for poison or slime. Put lights at the focal points and where
  the story needs them, not evenly everywhere. Darkness between lights is good.
- Light is stopped by walls and closed doors and passes through windows.

## 5. Check, then export

- `render_preview` for the whole map, and with `region` (cells) to look at a room closely. Look
  for: rooms reachable, doors on walls, objects not in walls, focal points visible, light where
  intended (a light outside a room lights nothing useful), red mask objects without tint, nothing
  empty or overcrowded. Fix what you see and look again.
- `save_map` to keep the map. For Foundry: `export_dd2vtt` (pixelsPerGrid 140 is a good size).
  Lights go to Foundry as weak vision lights, so the baked light is not doubled.
- Tell the user what you built (rooms and their focal points) and what you could not do (for
  example no fitting object in their packs).

## Example

"A crypt with 5 rooms, a trap and a water basin":

1. `create_map` 28 × 20.
2. `generate_rooms` region {x:1, y:1, width:26, height:18}, rooms 5, seed 3; `render_preview`.
3. `apply_style` "crypt" on the layer; `list_styles` style "crypt" for objects.
4. Biggest room: the water basin with `add_water` (an ellipse of 3 × 2 cells); a sarcophagus as
   focal point of another room; the trap as an object (`search_assets` "trap", "pressure plate"
   or "spikes") in a corridor.
5. Candles: `add_light` colour "ffb060", range 3, near the sarcophagus and the basin.
6. `render_preview`, fix, `save_map`, `export_dd2vtt`.
