# Phase 20 – Text on maps (version 0.19): implementation plan

**Plan state:** approved (maintainer, 2026-12-14; Q-183 to Q-185 decided as recommended) · **Done:** 2026-12-14 (P20-11 accepted).
The import of One Page Dungeon files was part of it and was taken out the same day (maintainer); its measurement and
plan are in the history of the repository (commit `f5fc78c`).

## Goal

Maps can carry text: place names, room numbers, titles, and notes that only the game master sees.

## Done when

- [x] A place name and a room number can be written on a map, by hand and through MCP, and look the same in the
      editor, in the PNG and in Foundry.
- [x] One map exports as a players' image without the game master's texts and as a game master's image with them.

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests, an MCP tool with description and example; screenshot tests, zoomed
      in for small text.
- [x] Tiled export gives the same image as a one-pass export, also with a text across a tile edge.
- [x] Maps of format 22 look the same.
- [x] New reference images and files approved.

## What is known

- Roofs are drawn after the light and take no part in it. Exports have an option for them.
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

### B. File format

One step, v23: the element `text`. The migration changes no data. The plugin API's types only gain.

## Tasks

| ID     | Task                                                                                    | Depends on |
| ------ | --------------------------------------------------------------------------------------- | ---------- |
| P20-01 | ADR-0029 text; samples of the fonts; measure sharpness, speed, line breaks in WebKitGTK | approval   |
| P20-02 | Core: element `text`, commands, format 23                                               | P20-01     |
| P20-03 | Render: text, outline, box; tiled export                                                | P20-02     |
| P20-04 | Desktop: text tool, panel, game master's texts in view and export                       | P20-03     |
| P20-05 | MCP: `add_text`, `update_text`, previews and exports; ceilings in Foundry               | P20-03     |
| P20-10 | Skills, website guide                                                                   | all above  |
| P20-11 | Acceptance: a labelled map in the editor and in Foundry; release 0.19                   | all        |

**Order:** as listed. The numbers P20-06 to P20-09 belonged to the import.

## Tests

- **Unit and property tests:** every command with execute and exact undo; migration from v22; no letter lost when
  lines are broken; the export leaves out every text for the game master.
- **Screenshots:** each font, outline, box, turned and broken lines, text on a dark map, zoomed in; the new panels.

## Out of scope

- Text along a line (rivers, roads)
- Notes as journal pins in Foundry; needs a new Lumencarta Importer and its own plan
- The user's own fonts: the map would look different on another computer

## Risks

| Risk                                                 | Mitigation                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Text looks different in the app and in Chromium      | Own fonts; line breaks measured first (P20-01), `pnpm live-check`       |
| Large texts in large exports are too big for the GPU | Drawn in pieces or with a limit; measured in P20-01                     |
| Secret notes end up in the players' image            | Left out by default, number shown in the panel, a test for every format |
