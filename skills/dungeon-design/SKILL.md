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
- Hand-made rooms: `add_room` (rectangle, polygon, ellipse, curve; cells). Overlapping or touching
  rooms merge into one room; each part keeps its floor (as a floor fill). Cut with
  `subtract_room`. Doors and windows: `place_door`, `place_window` with `near` on a wall.
- A corridor between two doors: place the doors first, then `add_room` the corridor from door to
  door with `keepDoors: true`; the doors stay in their walls. Without it the seam is open and the
  result's `notes` say which doors went.
- Give the party choices: at least one loop, and more than one way into important rooms.
- Every room gets a **focal point**: the thing players remember (an altar, a well, a throne,
  a collapsed floor, a pool). Place it off centre, with space around it to fight.
- Water: `add_water` (shape like `add_room`); paths and rivers: `draw_path`.

## Working with the tools

- A command answers with `ok`, the undo `step`, the `generated` IDs and `notes`, not with the map.
  Read `notes`: they say what happened that you did not ask for. Call `get_map_state` when you
  need the map; on a big map ask for one floor or layer (`floorId`, `layerId`).

## 3. Look

- `list_styles` shows the presets (crypt, tavern, cave, castle) and objects from the loaded packs
  that fit. `apply_style` gives a whole layer its walls, floors, doors, windows, light colours and
  ambient light in one step.
- Objects: find them with `search_assets` (or the lists from `list_styles`), place them with
  `place_asset` (x, y in **map pixels**: cell × 256 + 128 is a cell's centre) or scatter clutter
  with `scatter_assets`. Put objects on a layer above the floor (`add_layer` "Objects").
- A meadow around things: one `scatter_assets` over the whole area with `avoid`, e.g.
  `{"kinds": ["path", "water", "room", "asset"], "distance": 0.25}`. It keeps whole images off them;
  inside a room, `"wall"` alone keeps its walls free. Read `notes`: they say when fewer objects fit.
- Many pack objects have a **red part** meant to be coloured (tag or folder "Colorable"): give them a
  colour with `update_assets` `tint` ("rrggbb", e.g. "6e6a64" stone, "a08a6a" clay, "e8dcc0" wax).
  Only that part takes it: a bed keeps its wooden frame. On other images `tint` replaces all colours;
  `tintMode` "multiply" keeps them visible.
- Make the assets fit together with small colour changes instead of looking for others: `adjust`
  (hue, saturation, brightness, contrast) on objects, and `color` on walls, doors, paths and painted
  floors (`wallColor` and `floorColor` on rooms), also on terrain (`set_terrain_slot` with `color`: one
  grass texture serves for a green and a withered meadow in two slots). `gradient` instead of a tint
  gives every brightness its own colour: rust, ice, gold, old wood. Saturation −0.2 to −0.4 makes a crypt; keep the
  number of different colours small.
- To make a forest or rubble look natural, pick each object's colour from **three or four fixed
  values** per image and vary rotation, scale and mirror freely. Never give every object its own random
  `adjust` or `tint`: each different colour is a copy of the image and costs
  memory, and a thousand of them make the map open several seconds later.
- Soft transitions: `paint_floor` with `edge` {"width": 1} lets moss, sand, a rug or a blood-stained
  floor fade out; a path with `taperEnd` runs to a point (streams, cracks, claw marks), `offset` makes
  parallel paths differ, `reverse` in `update_path` turns a cliff to the other side.
- Rows and groups: place roughly, then `align_elements` (pillars, torches, benches) with `align` or
  `distribute`; `move_elements` shifts a whole group.
- Grass or moss inside a room: terrain lies under room floors, so either give the room no floor
  (`set_room_style` with floor null) and `paint_terrain` there, or lay a floor fill with a grass
  texture over the room floor with `paint_floor`.
- Less is more: the focal point, a few pieces of furniture that tell what the room is for, and some
  clutter at the walls. Keep the middle of fighting areas mostly free.

## 4. Light

- Light sets the mood. Dark places: ambient light low (`set_lighting` ambient "3a3a48" crypt,
  "33302c" cave); daylight "ffffff".
- `add_light` (x, y in map pixels; range in cells): warm "ffb060" for fire and candles, cold
  "80beff" for magic, green "4dd569" for poison or slime. Put lights at the focal points and where
  the story needs them, not evenly everywhere. Darkness between lights is good.
- Light is stopped by walls and closed doors and passes through windows.
- Outdoor maps and ruins: `set_sun` lights the whole map from one direction with long shadows
  baked in. Preset "moon" (cold, low, dark night; set it before adding torches and campfires) or
  "sun" (warm, high). `direction` is where the shadows fall (45 = to the lower right),
  `elevation` how high the light stands (low: long shadows). Walls cast shadows as high as the
  story height, so a narrow courtyard lies in shadow; windows and open doors let the light
  through onto the floor. Objects throw shadows by their height (`update_assets` `height` in
  cells; default by kind: trees 4, statues and pillars 2, rocks 1, furniture 0.75, rugs 0).

## Mood

- The look of the whole map, baked into its image: `set_look` with a preset – "gloom" (cool grey
  surroundings, warm saturated lights, darker edges: ruins, crypts, haunted places), "night",
  "warm" (taverns, homes), "day" – or single values (exposure, contrast, saturation, shadow and
  light colours, vignette, glow). "none" removes it. Set the look after the light: it grades the
  lit image.
- Lights glow with the look's glow; a fire or a magic source can glow more with `update_lights`
  `glow` (up to 2), a dim lamp less.
- Paint gloom and grime with `paint_mood` (soft strokes, mode "darken"): along walls and into
  corners, under furniture, around a dead campfire. `fill_mood` with `roomId` and a wide `softEdge`
  darkens a whole room towards its walls. Mode "tint" for blood or moss (`color`), "lighten" for a
  lit patch or mist. Keep it subtle: strength 0.3–0.6, and check with `render_preview`.
- Mood paint lies on its layer's floors and walls, under the objects of that layer.

- Posts at wall corners make buildings look built: `set_room_style` (or `set_wall_style` for
  free walls) with `posts` – `{"texture": {"builtin": "post-wood"}, "size": 0.4}` for timber
  houses and fences, `"post-stone"` for stone walls, or a pack object (`{"pack", "path"}`, e.g. a
  pillar from `search_assets`).

## Roofs

- `add_roof` over each building that players see from outside (villages, farms, a keep's
  towers): its shape is the building's outline (like `add_room`). `form` "hip" fits any outline;
  "gable" (two slopes, a ridge along the longer side) suits halls and barns and needs a
  rectangle. `list_roof_styles` gives the styles (built-in red tiles, slate, thatch, and pack
  styles); pass a style's `style` unchanged.
- Roofs hide the inside: in the Foundry scene until a token enters, and in PNG and dd2vtt only
  when the export asks for roofs. With `set_sun`, roofs throw long shadows and their houses are
  dark inside, so light the inside with `add_light` (hearth, candles).

## Text

- `add_text` writes place names, room numbers and notes; `update_text` changes them. `x`, `y` is the middle
  of the text. It lies above the light and the roofs, so it can be read on a night map too.
- Sizes that work (in cells): room number 0.8–1.2 ("cinzel", bold), place name 1–1.5 ("cinzel" or
  "grenze-gotisch"), note 0.4–0.5 ("alegreya-sans", `align` "left", `width` 4–6, `box` {}, `outline` null).
  Give a river or road its name with `rotation` along it. One font for all names of a map, one for notes.
- Put a number where nothing important lies, not on a door, a table or the light's centre.
- **Secrets only with `audience` "gm":** traps, treasure, hidden doors, what a creature plans. Exports and
  `render_preview` leave these texts out and say how many; `gmTexts` true shows them. Never write a secret
  into a text for everybody.
- Do not label every object: the picture shows a table is a table. Add texts when the user wants a keyed map
  or names, not by yourself.
- In Foundry the name of a house belongs on its top floor, within the walls: it is read on the closed roof and
  fades with it. A text that reaches beyond the walls leaves its end standing; set `width`.

## 5. Buildings with several floors

- Towers, inns with an upper storey, cellars: one map, several floors. Floors are ordered bottom to
  top; `add_floor` adds one (without `index` on top; `index` 0 makes a cellar). Every floor has
  its own layers, rooms, objects and light. `get_map_state` lists floors with their IDs.
- Draw each floor over the same cells as the floor below, so walls line up: an upper room sits on
  the walls of the room under it. Outer walls of a tower are the same on every floor.
- Ways between floors: `add_connection` (type `stairs`, `ladder` or `trapdoor`; a rectangle in
  cells; `toFloor` the floor it leads to). Add it once, on either of its two floors: it works both
  ways. Stairs need about 1 × 3 cells, a ladder 1 × 1 or 1 × 2, a trapdoor 1 × 1. Change it with
  `update_connection`, remove it with `delete_element`.
- Openings in a floor: `add_opening` on the upper floor (shapes like `add_room`) for a stairwell
  over the stairs, a gallery over a hall or a collapsed floor; `close_opening` closes part of one
  again. An opening cuts its own layer and the layers below it, so a bridge or railing on a
  higher layer stays visible.
- `set_story_height` sets the height of every floor in cells (default 4); it matters for Foundry.
- Previews and exports show one floor: `render_preview` and `export_png` / `export_dd2vtt` take
  `floorId`; dd2vtt has no floors, so stairs and openings are not part of it.
- For Foundry V14, export the whole building as one scene with levels: `export_foundry_scene`
  (a `.lcscene` file, imported in Foundry with the Lumencarta importer module). Each floor becomes a
  level with its own image, walls, doors and lights; stairs, ladders and trapdoors let tokens
  change floors; tokens do not see through floors, but through openings. `floorId` exports one floor as
  a scene of its own.
- In a village, paint terrain on the ground floor only: in Foundry each house then opens by itself when a
  token enters. An upper floor with terrain covers the whole map, so all houses open together.
- Scenes and `export_webp` take `quality` (1–100, default 90): leave it out unless the user wants
  smaller files (75) or exact ones ("lossless", many times larger).

## Building a big map with a script

For hundreds of objects a script that calls the MCP server is fine. It must not be able to hang
silently:

- Cap every loop that looks for a random free spot ("try until 190 plants are placed"): at most
  about 50 tries per object, then stop and print how many were placed. Never `continue` without
  counting the try. Mostly no such loop is needed: `scatter_assets` with `avoid` does it in one
  call and one undo step.
- Distance to a path: guard against segments of length 0 (doubled points, a path joined with its
  reverse). They give 0/0 = `NaN`, and every comparison with `NaN` is false, so no spot is ever
  free.
- Print progress (step, number of calls, seconds) and run the script with `timeout`, set to about
  twice the time of the last good run.
- After changing a placement rule, first run the script with the tool calls stubbed out; that
  takes seconds and shows a hang at once.
- A run that takes much longer than the one before is a bug until shown otherwise. Look where it
  stands (last progress line, CPU use of the script) before you start it again or tell the user
  that it is only slow.

## 6. Check, then export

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
