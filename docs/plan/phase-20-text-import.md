# Phase 20 – Text on maps, One Page Dungeon import (version 0.19): implementation plan

**Plan state:** approved (maintainer, 2026-12-14; Q-183 to Q-185 decided as recommended).

## Goal

Maps can carry text: place names, room numbers, titles, and notes that only the game master sees. With that in
place, a dungeon from Watabou's One Page Dungeon generator becomes a Lumencarta map in one step, with its numbers
and notes.

Decided by the maintainer, 2026-12-14:

1. Text first, then the importer.
2. The numbers of the rooms are visible to everybody, the texts of the notes only to the game master.
3. The title becomes the name of the map, the story a note; neither is drawn into the players' image.
4. The import makes a new map with textures of the user's choice. Claude can start it too and furnish the rooms
   after the notes.

## Done when

- [ ] A place name and a room number can be written on a map, by hand and through MCP, and look the same in the
      editor, in the PNG and in Foundry.
- [ ] One map exports as a players' image without the game master's texts and as a game master's image with them.
- [ ] The three dungeons of the maintainer open as maps whose rooms, doors, water, columns and numbers match their
      pictures.
- [ ] An imported dungeon stands in Foundry: doors open, the secret door is hidden, walls block sight.
- [ ] Claude imports a dungeon and furnishes it after its notes.

Additional exit checks derived from CLAUDE.md:

- [ ] Every new command: execute and undo tests, an MCP tool with description and example; screenshot tests, zoomed
      in for small text.
- [ ] Tiled export gives the same image as a one-pass export, also with a text across a tile edge.
- [ ] Maps of format 22 look the same.
- [ ] The importer is fuzzed: a broken file gives a clear message, never a crash or an endless loop.
- [ ] New reference images and files approved.

## What is known

- The file of the generator: measured in [one-page-dungeon.md](../behavior/one-page-dungeon.md).
- The registry has a slot for importers (title and file extensions), but nothing uses it yet: no menu entry, no MCP
  tool. `packages/export/src/import` reads DungeonDraft maps for our tests only.
- `generate.rooms` already builds one room outline from rectangles, with doors in pieces of wall across the openings.
- Roofs are drawn after the light and take no part in it. Exports have an option for them.
- Objects need an image from a pack. Built-in images exist for walls, floors, doors, paths, posts and roofs.
- A connection (stairs) always leads to another floor; there are no steps within a floor.
- Doors are `door`, `secret-door` or `window`, with any image. There is no built-in image of bars.
- The UI ships its own fonts (ADR-0026), so text looks the same on every computer.

**Measured in P20-01** ([text-rendering.md](../behavior/text-rendering.md)): how sharp and how fast text is in WebKitGTK,
and that the app and Chromium break the browser's text at different places.

## Design

### A. Text on the map (P20-01 to P20-05)

- **Model:** a new element `text` on a layer:
  - `text` (up to 2,000 characters, with line breaks), `x`, `y` (its centre), `rotation`;
  - `font`, `size` (height in cells), `bold`, `italic`, `align`, `color`, `opacity`;
  - `outline`: colour and width, or none, so text is readable on any ground;
  - `width` in cells at which lines break, or none;
  - `box`: fill, border and padding, or none;
  - `audience`: `all` or `gm`.
- **Fonts** are built in, see Q-184. Their licence files go into the app's list of licences. A font name the app does
  not know falls back to the standard font with a message; the map keeps the name.
- **Drawing:** above everything else of its floor, see Q-183. Text is drawn again at the zoom and the export size, not
  enlarged.
- **Layout** in the core, from the numbers of the font files, and drawing from their outlines (ADR-0029): the browser's
  text functions break lines differently per engine and size (measured in P20-01).
- **Game master's texts** have a small mark in the editor. View → Game master's texts hides them.
- **Export:** PNG, WebP, dd2vtt and Foundry scenes leave them out unless "Game master's texts" is ticked. The panel says
  how many are left out. Text for all is part of the image.
- **Foundry:** the ceilings of the floor below cover texts too, or they would stay when the floor fades (Q-180).
- **Commands:** `text.add`, `text.update`; moving, deleting, copying and aligning as for other elements.
- **UI:** a text tool: click, type, done; a panel with the fields above and a few ready styles of our own (place name,
  room number, note in a box).
- **MCP:** `add_text`, `update_text`; `render_preview` gets `gmTexts`.

### B. Import (P20-06 to P20-10)

- **Importers work:** `ImporterDefinition` gets a function that reads the bytes of a file and returns a map and notes
  about what was left out. The built-in importer registers like any other. Plugins cannot register importers in this
  phase.
- **Result:** a new, unsaved map, two cells larger than the dungeon on every side, one cell per square, straight.

| In the file  | On the map                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------- |
| rectangles   | one room outline; `rotunda` as a circle                                                       |
| door 0       | nothing                                                                                       |
| door 1, 5    | a door, a double door in a piece of wall across the passage                                   |
| door 2       | two short pieces of wall that leave the middle open                                           |
| door 3, 8, 9 | steps, see below. 3 and 8 end at a wall, as the map ends there                                |
| door 4       | a door with bars, closed (Q-185)                                                              |
| door 6       | a secret door on the near edge                                                                |
| door 7       | a locked door on the near edge                                                                |
| columns      | round holes in the room outline, so they are walls and block sight                            |
| water        | a water area with round corners, cut off at the floor                                         |
| numbers      | text for all, at their place                                                                  |
| notes, story | text in a box for the game master, beside the rooms where there is room, the story at the top |
| title        | the name of the map                                                                           |

- **Steps** are a new built-in path image, `path-steps`, drawn by us. A path has the right width and direction already,
  and no map needs a pack for it.
- **Placing the notes** looks through a fixed number of places; if none is free, the note goes next to its number. No
  open-ended loop.
- **UI:** File → Import… with a choice of wall, floor and door textures and whether to take the notes; unsaved changes are
  asked about as for File → Open.
- **MCP:** `import_map` with the path and the same choices. It answers with the IDs of the numbers and notes, so Claude
  knows which room is which.
- **Skill** `adventure-to-map`: a section "From a One Page Dungeon": import, read the notes, furnish, compare.

### C. File format

One step for the whole phase, v23: the element `text`, the built-in images `path-steps` and `door-bars`. The migration
changes no data. The plugin API's types only gain.

## Tasks

| ID     | Task                                                                                    | Depends on |
| ------ | --------------------------------------------------------------------------------------- | ---------- |
| P20-01 | ADR-0029 text; samples of the fonts; measure sharpness, speed, line breaks in WebKitGTK | approval   |
| P20-02 | Core: element `text`, commands, format 23                                               | P20-01     |
| P20-03 | Render: text, outline, box; tiled export                                                | P20-02     |
| P20-04 | Desktop: text tool, panel, game master's texts in view and export                       | P20-03     |
| P20-05 | MCP: `add_text`, `update_text`, previews and exports; ceilings in Foundry               | P20-03     |
| P20-06 | Importers in the registry, File → Import…, `import_map`                                 | approval   |
| P20-07 | Built-in images `path-steps`, `door-bars`                                               | Q-185      |
| P20-08 | Read the dungeon file: rooms, doors, columns, water; fuzzing                            | P20-06, 07 |
| P20-09 | Numbers, notes and story; compare the three dungeons with their pictures                | P20-05, 08 |
| P20-10 | Skills, website guide                                                                   | all above  |
| P20-11 | Acceptance: a labelled map and an imported dungeon in Foundry; release 0.19             | all        |

**Order:** as listed. If the phase gets too long, text (to P20-05) is released alone as 0.19 and the import as 0.20.

## Tests

- **Unit and property tests:** every command with execute and exact undo; migration from v22; the export leaves out every
  text for the game master; for random dungeons every floor square lies in the room, every door sits on a wall and
  no water lies outside the floor.
- **Fuzzing:** cut-off, changed and huge files; unknown door types give a note and an open passage.
- **Screenshots:** each font, outline, box, turned and broken lines, text on a dark map; one dungeon with every door
  type, a round room, water and columns.
- **Fixtures** are small dungeons written by us. The maintainer's three files are compared locally and do not go into the
  repository, as the terms for the generator's output have not been checked.

## Out of scope

- Text along a line (rivers, roads)
- Notes as journal pins in Foundry; needs a new Lumencarta Importer and its own plan
- The user's own fonts: the map would look different on another computer
- The drawn look of the original (hatching, paper)
- Other generators (caves, cities, villages)

## Risks

| Risk                                                 | Mitigation                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Text looks different in the app and in Chromium      | Own fonts; line breaks measured first (P20-01), `pnpm live-check`       |
| Large texts in large exports are too big for the GPU | Drawn in pieces or with a limit; measured in P20-01                     |
| Secret notes end up in the players' image            | Left out by default, number shown in the panel, a test for every format |
| The generator changes its file                       | Tolerant reader, unknown things named in the notes of the import        |
| Columns as holes look wrong with thick walls         | Tried first in P20-08; otherwise an image from a pack                   |
