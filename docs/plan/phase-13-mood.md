# Phase 13 – Mood: implementation plan

**Plan state:** approved (maintainer, 2026-12-10; Q-089 to Q-092: recommendations accepted).

## Goal

A map gets the mood of a professionally graded battle map: cool and desaturated where it is dark,
warm where light falls, glowing candles and fires, darker edges, and gloom or grime painted by
hand. Everything is baked into the map image, so Foundry shows the same.

Started from the maintainer's reference (2026-12-10, a commercial "Gloom" tavern map, not in the
repository): what makes its mood, and what Lumencarta lacks. Of the six missing tools the
maintainer chose three for this phase: **colour grading with vignette (1), glow of lights (2) and
a mood brush (4)**. Directional moon or sun light with long shadows (3), roofs (5) and posts at wall
corners (6) stay for later.

## Done when

- [x] A night tavern built in Lumencarta has the reference's kind of mood: cool, desaturated
      surroundings, warm lit rooms, glowing candles and fireplace, darker edges, painted gloom
      (judged by the maintainer on screenshots and in the app).
- [x] The same map in Foundry (dd2vtt) shows the same image as the editor's export.
- [x] Claude can set the mood through MCP ("make it gloomy") and paint with the mood brush.

Additional exit checks derived from CLAUDE.md:

- [x] Every new command: execute and undo tests, an MCP tool with a description and an example;
      screenshot tests for what changes the view (zoomed ones for small details such as one glow).
- [x] Tiled export gives the same image as a one-pass export (glow reaches across tile edges).

## What is known

- **The light pipeline** (ADR-0016): the content of a floor and the grid are drawn into a
  container (`#lit` in `MapView`, `world` in `renderMapImage`), and the light map multiplies it in
  one filter. Export renders tiles with a margin (`pad`) so blurred shadows reach across tile
  edges; the same margin can carry glow.
- **The terrain splat** (ADR-0014) is a raster of 4 × 4 pixels per cell in 64 × 64 tiles, packed
  as strings in the map file; a brush stroke is one undo step and only changed tiles are uploaded
  again. A mood brush can reuse the raster, codec and brush code.
- **DungeonDraft has no colour grading, glow or mood brush** that we use as a reference; this is
  our own look, judged on screenshots (as UI-7). Nothing needs measuring in DungeonDraft or
  Foundry: everything is baked into the image.
- The roadmap lists "render effects such as fog or colour grading" as plugin contributions. The
  plugin API cannot add render effects yet; the built-in effects come first, a plugin interface
  for effects later (out of scope).

## Design

### A. Colour grading and vignette (P13-02, P13-03)

- **The map's look** (`map.look`, optional; absent = no grading, the image as today):
  - `exposure` (−2 … +2 stops, 0), `contrast` (0 … 2, 1), `saturation` (0 … 2, 1);
  - split toning: `shadows` colour and strength, `highlights` colour and strength (the reference's
    blue-grey darks and golden lights), and `balance` (where shadows end and highlights begin);
  - `vignette`: strength (0 … 1), size and softness, relative to the map (not to a tile).
- Applied **after the light** on the finished image, grid included (like the light,
  dungeondraft-lights.md), in the editor and in every export (PNG, dd2vtt, previews). Per pixel,
  except the vignette, which uses the pixel's map position, so tiles need no margin for it.
- **Presets** (`look.preset` is only a name; the values are stored): "Gloom", "Night", "Warm",
  "Day", "None". Values chosen on screenshots with the maintainer.
- Command `map.setLook` (MCP `set_look`): a preset and/or single values; one undo step.

### B. Glow of lights (P13-04)

- Lights get a halo beyond their lit circle, brightest at the source: candles, lanterns, fire.
  Q-089: the glow comes from the **lights** (a soft additive halo per light, strength from its
  intensity and colour) – **recommended**; the alternative, a bloom of every bright pixel of the
  image, would also make white floors and paper glow.
- Map-wide `look.glow` (strength, size in cells; 0 = off) and per light `glow` (0 … 2, default 1,
  so a single light can glow more or not at all).
- Drawn after the light, before the grading (graded like everything else). Export pads tiles by
  the glow's reach, so a halo crosses tile edges without a seam (exit check).

### C. Mood brush (P13-05, P13-06)

- A new element kind `paint` on a layer: one colour, a blend mode and a painted strength raster
  (the terrain raster and codec, Q-090: 8 × 8 pixels per cell, twice the terrain's, for grime
  along walls).
- Blend modes: **darken** (multiply: gloom, soot, grime), **tint** (colour: blood, moss, a cold
  patch), **lighten** (screen: a lit patch, mist).
- Q-091: a `paint` element is **part of its layer** (drawn in layer order, lit by the lights and
  graded like the rest), so gloom lies on the floor and under objects of higher layers –
  **recommended**; the alternative, one overlay above everything after the light, would also
  darken lit candles.
- Commands like the terrain's: `paint.stroke` (points, size, strength, hardness, erase; one stroke
  one undo step), `paint.fill` (a shape or a room, soft edge), `paint.update` (colour, mode,
  opacity). MCP `paint_mood`, `fill_mood`, `update_mood`.
- Desktop: a mood brush tool with colour, mode, size, strength and hardness; Erase.

### D. Desktop (P13-07)

- A **Look** panel next to Lighting…: presets as buttons with a small preview, sliders for the
  values, glow; changes show live and are one undo step per change (like the lighting panel).
- The mood brush tool (C).
- Performance: grading and glow are one more filter pass in the editor; checked on the large test
  map (phase 11 budget).

### E. File format, MCP, skill (P13-02, P13-08)

- Format 15: `map.look`, `light.glow`, the `paint` element kind; migration from 14 (nothing to
  change: absent means off).
- MCP tools `set_look`, `paint_mood`, `fill_mood`, `update_mood`; the skill `dungeon-design` gets a
  "Mood" section (which preset for which place, gloom along walls and in corners, glow at fires).

### Notes from the implementation (P13-01, P13-02, P13-05)

- ADR-0021 written. `model/look.ts`: `lookSchema`, the presets (data), `presetOf`, `gradeColor`
  (the one definition of the grading, tested in Node: neutral look changes nothing, presets stay
  in 0…1, exposure, contrast, saturation, split toning, vignette). `colorSchema` moved to
  `model/color.ts` so `look.ts` and `schema.ts` do not import each other.
- `map.setLook` derives the preset name from the values (a preset whose values were changed has
  none) and removes the look when it is neutral; its inverse is the internal `map.restoreLook`,
  which puts back the old look exactly. Lights take `glow` in `add_light` and `update_lights`.
- Mood paint: one `paint` element per mode and colour on a layer; strokes and fills of that mode
  and colour go into it, erasing works on all paint of the layer and removes emptied elements.
  The raster is the terrain splat with two weights per pixel (none, paint) at 8 per cell: the
  terrain raster and brush now take the resolution as a parameter (terrain stays 4).
- The example map has the "gloom" look, light `id-15` with glow 1.5 and the paint `id-18`.
- Found on the way: after every command all elements of the map were validated again, decoding
  every terrain and paint tile. Now only elements that are not the same objects as before the
  command are checked (the model is immutable). The random-script property tests had begun to hit
  their 5 s limit under the full parallel run with coverage; they now run in about half the time
  of before this change, without fewer runs or a longer limit.

### Notes from the implementation (P13-03, P13-04)

- `GradingFilter` (`render/src/grading.ts`) follows `gradeColor` step by step; a hidden sprite over
  the whole map gives each pixel its map position (vignette). It runs after the light filter in
  the editor and in `renderMapImage`. e2e `grading.spec.ts`: the graded export equals
  `gradeColor` of the ungraded export on 300+ sample pixels within 3/255 (8-bit rounding).
- Glow: each baked light gets a halo mesh (its visibility polygon, reach 2 R, exp(−2 (d/R)²)),
  rendered into a glow map beside the light map and added in the light filter. It needs no tile
  margin.
- Gloom values chosen by the maintainer on screenshots (variant C, 2026-12-10). Saturation now acts
  on the darks and mid tones and fades out towards white, so warm lights stay saturated while the
  surroundings turn grey (maintainer, 2026-12-10); a cold light no longer gets a yellow core.
- Tiled export with the look: 5 of 2.46 million colour values differ by 2 steps from the one-pass
  image (without the look: at most 1, Q-029), at one edge in the image, not along tile borders –
  the grading's contrast amplifies the known rounding step. The maintainer allowed 2 steps for
  exports with a look (Q-095).

### Notes from the implementation (P13-06 to P13-08)

- `PaintView` draws a paint element as a one-channel mask (8 per cell, linear filtering) in the
  paint's colour; the mesh's blend mode does the mode: darken = multiply (image × (1 − a + colour ·
  a)), tint = normal, lighten = screen. In `FloorContent` it is a pass of its layer after the
  floors and walls, before the object shadows and objects. e2e `mood-paint.spec.ts` checks the
  three modes numerically on the exported image and that an object stays on top.
- Desktop: the mood brush tool (K) shares the terrain stroke code (live preview, one command on
  release, preview equal to the result); erasing previews on every paint of the layer. The Look
  panel (Look… in the top bar): presets and sliders, one undo step per change. Placed lights have
  a Glow slider.
- MCP: `set_look`, `paint_mood`, `fill_mood`, `update_mood` come from the commands; the skill
  `dungeon-design` has a "Mood" section.

## Tasks

| ID     | Task                                                                          | Depends on |
| ------ | ----------------------------------------------------------------------------- | ---------- |
| P13-01 | ADR-0021: look pipeline (grading, glow, mood brush) and format 15             | approval   |
| P13-02 | Core: `map.look`, presets, `map.setLook`, `light.glow`, format 15             | P13-01     |
| P13-03 | Render: grading and vignette (editor, export, previews)                       | P13-02     |
| P13-04 | Render: glow of lights, tile margin                                           | P13-02     |
| P13-05 | Core: `paint` element, stroke, fill, update commands                          | P13-02     |
| P13-06 | Render: `paint` element with blend modes                                      | P13-05     |
| P13-07 | Desktop: Look panel, mood brush tool                                          | P13-03–06  |
| P13-08 | MCP tools and the skill section                                               | P13-02, 05 |
| P13-09 | Acceptance: a night tavern with the reference's mood, in Foundry (maintainer) | all        |

## Questions

- Q-089: glow from the lights (recommended) or a bloom of bright pixels.
- Q-090: mood brush resolution 8 × 8 per cell (recommended) or the terrain's 4 × 4.
- Q-091: mood paint as part of its layer (recommended) or one overlay above everything.
- Q-092: work on phase 13 while phase 12 waits for the Foundry measurement (P12-01).

## Out of scope

- Directional moon or sun light with long shadows (tool 3), roofs (5), posts at wall corners (6).
- A plugin interface for render effects.
- Animated effects (flickering light, moving fog); Foundry does those at play time.
- Local contrast ("clarity") and sharpening.
