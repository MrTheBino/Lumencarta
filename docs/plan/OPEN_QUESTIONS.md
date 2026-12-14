# Open questions

Questions that need a decision from the maintainer, or a measurement before anyone can
implement. Anyone may add a question. Only the maintainer resolves one; resolved questions move
to the bottom with the decision and date.

Format: `Q-<number>` · phase · question · options (with a recommendation) · raised by.

## Open

None.

## Resolved

### Q-190 · User interface · Reference images of the File menu and the recent maps

Candidates: `menu-file.png` (changed: the entry "Open recent"), `menu-recent.png` (new).

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** approved.

### Q-179 · User interface · Recently opened files

**Wanted** by the maintainer, 2026-12-13; **built** 2026-12-14 as proposed: File → Open recent with the last ten maps,
newest first, by file name with the folder beside it, and "Clear the list". Opening, saving under a new name and
restoring unsaved work put a map on top, also when Claude does it in the running app. The list is kept in the settings on
this computer. Unsaved changes are asked about as for File → Open. A map that cannot be read is named with the reason,
and goes from the list only when the user wants it. No start screen with the list for now.

### Q-189 · Phase 20 · Text and closed roofs in Foundry

Roofs are an image of their own there, so text of the floor would lie under a closed roof.

**Decision (maintainer, 2026-12-14):** text lies over the roofs, as in the editor, and fades with them.

### Q-188 · Phase 20 · Reference images of the text tool

Candidates: `text-panel.png`, `texts-gm-marks.png`.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** approved.

### Q-187 · Phase 20 · Reference images of text on maps

Candidates: `texts-fonts.png`, `texts-boxes.png`, `texts-zoomed.png`.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** approved.

### Q-186 · Phase 20 · Reference file of format 23

Candidate: `v23-example.lumencarta`, the example map of v22 with a label and a note for the game master.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** approved.

### Q-185 · Phase 20 · The portcullis

Door type 4 of the dungeon file has no match. In Foundry a closed door blocks sight; one sees through bars.

- **(a)** A door with a built-in image of bars that blocks sight until it is opened. Small (**recommended** for now).
- **(b)** A new kind of door that blocks movement but not sight, also for prison cells. Changes the model, the export and the
  door tools; a phase item of its own.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** (a) a portcullis is a door with an image of bars. Dropped the same day
with the import it was for.

### Q-184 · Phase 20 · Which fonts come with the app

They must be free to ship and have German umlauts.

- **(a)** Five of different character: plain, old book, engraved capitals, medieval, handwriting. The agent checks licences
  and letters and shows samples before they are built in (**recommended**).
- **(b)** Only the font of the app; more later.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** (a) samples first. Chosen from them the same day: Alegreya Sans,
Signika (the font Foundry labels maps with), IM Fell English, Cinzel, Grenze Gotisch and Kalam.

### Q-183 · Phase 20 · Text and the light

Is text on the map lit like the ground, or drawn above the light?

- **(a)** Above light and look, like roofs: always readable, also on a night map (**recommended**).
- **(b)** Lit like the ground: a word painted on the floor gets dark with it.
- **(c)** A choice per text; more to build and to explain.

Raised by: agent, 2026-12-14.
**Decision (maintainer, 2026-12-14):** (a) above light and look.

### Q-182 · Foundry · A token in one house opened all houses of the floor

**Decided and built** 2026-12-13 (maintainer). Foundry fades a region as a whole, and a floor had one ceiling and
one floor surface. Both are now split per house: what rooms, roofs or walkways connect on any floor above is one
house. Walkways and objects away from every house share one region, so a wood does not become hundreds. A floor
above with terrain still counts as the whole map, so there all houses open at once: paint terrain on the ground
floor only. Checked in Foundry with a village of four houses (one to three storeys) and two walkways, with tokens
outside, in each house, on two floors and in two houses at once. This also solves the annex of Q-181. Scenes must be
exported and imported again.

### Q-181 · Foundry · Roofs did not fade over a token in the house

Found 2026-12-13 while checking Q-180 in Foundry 14.371, on houses with one and two floors: a token in the house
triggered the roof's ceiling, but the roof stayed and hid the token. **Our fault:** a level's foreground is not
faded by a surface at its own elevation, and our roof ceilings ended exactly there, at the top of the level.
P15-13 accepted the roofs on 2026-12-11; why it was not noticed then is not known. A floor with nothing but a
roof had no ceiling below it either.

**Decided and built** 2026-12-13 (maintainer): the ceiling of a roof ends 0.02 cells (0.1 ft) below the top of its
level, and the ceiling of a floor also covers the roofs of the floors above, without their eaves. Checked in Foundry
with a house of one floor, of two, with a floor that is only a roof, and with a roofed annex: the roof fades for a
token inside, on each floor, and stays for a token right beside the wall. The eaves stay as a narrow rim. As before
(one region per floor), a token in the annex also opens the upper floor of the house beside it. Scenes must be
exported and imported again.

### Q-180 · Foundry · Floors drawn only with paths or objects did not fade

Left over from Q-177. Reproduced in Foundry 14.371: under a walkway or a table of the floor above a token was
hidden and nothing faded, as the scene had no region there.

**Decided and built** 2026-12-13 (maintainer):

- The **ceiling** of a floor, which blocks nothing, also covers the paths, objects, free walls, water and
  stairs of the floors above, with their drop shadows. An object counts with the box of its image. Gaps up to
  half a cell between them are closed, so the view does not flicker under two walkways side by side.
- The **floor surface**, which blocks sight, light and movement, also covers paths in their width, but no
  objects, walls or water: a tree top or a barrel is no floor. A floor made of objects alone therefore fades, but
  one can see and move through it; paint a floor there to change that.
- Nothing reaches over the edge of the map.

Every path counts as a floor to stand on, a rope or a railing too. Checked in Foundry with walkways (straight, curved, side by side), turned objects and a
free wall, with a token below, beside and on top. On the maintainer's maps with several floors the regions stay
the same, except for the ceilings of two. Scenes must be exported and imported again.

### Q-178 · Export · Floors one by one

**Wanted and built** 2026-12-13 (maintainer). The export panel offers, for maps with several floors, every floor
as a file of its own, for all formats, and for a Foundry scene also one floor alone. File names get the
floor's number and name; the app asks before it replaces any. `export_foundry_scene` takes `floorId`. A scene
of one floor has one level, an opaque image that still shows the stairs, and no stairs region. Checked in
Foundry with one floor of "Master of the Fallen Fortress".

### Q-177 · Foundry · Only a carpet of the upper floor faded, not the whole floor

Reported by the maintainer, 2026-12-13, with "Master of the Fallen Fortress": on the fourth floor only the
corridors of the floor above faded under the mouse. Reproduced in Foundry 14.371. **Our fault:** the surfaces
of a storey came from its rooms and painted floors only. This map draws its upper floors on terrain, which
covers the whole map, and the only large painted floor of the fifth storey is a carpet in those corridors.

**Fixed:** a storey with terrain counts as the whole map. Its ceiling covers the storey's own rooms and
everything drawn above it, but not its own terrain, or a house would vanish for a token in its garden.
Checked in Foundry on all five levels, with the mouse inside and outside and with a token. Scenes imported
before must be exported and imported again. Storeys whose floor is drawn only with paths or objects, without
terrain, room or painted floor, still have no surface there.

### Q-176 · Release · The licences of the libraries in the app are not shipped with it

Noticed while adding libwebp (BSD licence): its licence asks that its notice comes with the app. The same holds
for many other libraries in it (MIT, BSD, Apache: Rust crates, PixiJS, Svelte and others), and so far only
the fonts are named (Help → About). This is not new, but should be put right.

Options: **(a)** make a file with all notices when building (for example with `cargo about` and a licence tool
for pnpm), ship it with the app and link it in the About dialog (**recommended**, before the next release);
**(b)** keep such a file by hand.

Raised by: agent, 2026-12-13.

**Decided and built** 2026-12-13 (maintainer): (a), with a script of our own instead of two tools.
`pnpm licenses:update` (`scripts/third-party.mjs`) writes `apps/desktop/src/licenses/third-party.txt` from what
is really built in: the modules in the bundles of the app and the MCP server, the Rust crates linked on
any supported system, the C code of libwebp and the fonts. Help → About shows it. `pnpm lint` fails when the
libraries changed and the file did not. The AppImage already holds the notices of its system libraries
(`usr/share/doc`, checked in 0.18.1).
Reference `about-dialog.png` (the new button) approved by the maintainer, 2026-12-13.

### Q-175 · Export · To do: choose how strongly WebP images are compressed

**Wanted** by the maintainer, 2026-12-13. WebP exports and `.lcscene` files are very large. The
quality should be a setting with a good default, for WebP images and for the images in a Foundry scene.

Cause: the app writes WebP without loss only (`image-webp` 0.2 in `src-tauri/src/export.rs`, whose encoder has
no lossy mode). Measured with Pillow (libwebp) on images exported by the app:

| Image                                  | Today   | Quality 75 | Quality 85 | Quality 90 | Quality 95 |
| -------------------------------------- | ------- | ---------- | ---------- | ---------- | ---------- |
| Winter's Daughter – Mound, 3128 × 4080 | 15.0 MB | 0.8 MB     | 1.3 MB     | 1.8 MB     | 3.0 MB     |
| Test house, ground floor, 1600 × 1500  | 2.4 MB  | 0.10 MB    | 0.17 MB    | 0.26 MB    | 0.47 MB    |
| Test house, roofs, see-through         | 0.9 MB  | 0.05 MB    | 0.08 MB    | 0.10 MB    | 0.15 MB    |

Proposal: quality 1–100 plus "lossless", default **90** (about an eighth of today's size or less), in the export
panel, in `export_png` for WebP and in `export_foundry_scene`; remembered in the settings.

To settle in the plan:

- The encoder: libwebp through a Rust crate (C code in the build for Linux, Windows and macOS). The web view's
  own encoder is not safe to rely on.
- The alpha channel of upper floors stays lossless, or their edges get fringes.
- By eye: dark gradients (gloom, vignette) at 85 and 90, and whether 90 is the right default.
- dd2vtt files hold a PNG today; whether their importers read WebP is a question of its own.

Raised by: maintainer, 2026-12-13.

**Built** 2026-12-13: quality 1–100 or "lossless", default 90, in the export panel (remembered), in
`export_foundry_scene` and in the new tool `export_webp`. Decisions and measurements: ADR-0013, addition.
dd2vtt files still hold a PNG.
Reference `export-panel.png` (the new fields) approved by the maintainer, 2026-12-13.

### Q-174 · Foundry · Upper levels hide the view on stairs and under galleries

Read in Foundry 14.371, not yet seen in Foundry: upper levels fade only while a token is under a surface. Our
floor surfaces leave out the openings, so a token on stairs or under a gallery hole is under none, and the next
level is drawn over it. The official demo has a ceiling per room as well (`placement: "top"`, occlusion only);
we write one only for roofs. The maintainer has two test scenes, without and with ceilings.

Options: **(a)** write a ceiling for every storey with one above it, over its floor area with the openings
(**recommended** if the second test scene behaves well); **(b)** leave it.

Also: `export_foundry_scene` counts the roof image as a level in its answer ("levels": 4 instead of 3).

Raised by: agent, 2026-12-13.

**Decided and built** 2026-12-13 (maintainer): (a). The test scene with ceilings behaves well in Foundry; the
export now writes exactly its regions. The answer of `export_foundry_scene` counts floors, not images.

### Q-173 · Foundry · To do: global illumination on in exported scenes

**Decided** by the maintainer, 2026-12-13. A scene imported from a `.lcscene` must have Global
Illumination switched on, threshold 1. Today the export writes no `environment`, and Foundry's default is off
(read in Foundry 14.371, `common/documents/scene.mjs`), so baked maps are dark where no light reaches.

- Write `environment.globalLight` with `enabled: true` and the threshold (`darkness.max`) 1 in `scene.json`
  (`packages/export/src/foundry-scene.ts`), with a test. The importer passes `scene` on unchanged, so it
  should need no change (check in Foundry).
- Update ADR-0020 (it says `environment` is not written) and `docs/scene-format.md`.
- dd2vtt files are imported by Foundry or another module, not by ours: find out whether the file can ask for it.

**Built** 2026-12-13 for `.lcscene`. For dd2vtt it is not possible from our side: the module that imports
those files (`dd-import` 6.1.2) does not pass `environment` on to the scene, and Foundry itself has no
importer for them. There it must be switched on by hand.

### Q-172 · Rendering · The first preview differs from later ones along the bottom edge

Found while comparing previews for Q-171. "Winter's Daughter – Tower Exterior" at 2000 px: the first preview
after the hidden app starts differs from all later ones in a band along the bottom edge, about 75 px high
(67,269 pixels, at most 18 of 255 levels). Later ones are equal to each other. It was so before phase 19's
changes to previews too. Four other maps show no difference.

Not known: the cause, which of the two pictures is right, and whether exports have it as well. A guess, not
checked: a blur (drop shadows, or the soft edge of sun shadows) reads past the edge of its picture and finds
what an earlier one left there.

Options: **(a)** find the cause and fix it with a test that fails before (**recommended**); **(b)** leave it, as
it is hard to see.

Raised by: agent, 2026-12-12.

**Fixed** 2026-12-12 (decided: (a)). Cause: PixiJS's blur (`BlurFilterPass`, 8.23) takes its pictures in
between from a pool and, with WebGL, does not clear them. They are larger than what is blurred. The shader
keeps its reads inside the picture, but filters are compiled with `mediump` precision, and on a graphics
card the clamped coordinate lands next to the edge, where an earlier picture's rest was. SwiftShader (the
browser tests) computes exactly, so no browser test can show it. `CleanBlurFilter`
(`packages/render/src/clean-blur.ts`) clears every picture in between; a lint rule keeps PixiJS's blur out.
Checked in the real app: "Tower Exterior" drawn four times, with another map between, is now always the
same picture, the one the first preview gave before. "The Ensorcelled Cellar" changed in 349 pixels (at most
8 levels) of a narrow strip: there, too, rests were in the first picture already. No reference image
changed. Test: `clean-blur.test.ts` (every pass but the last clears its output), fails without the fix.

### Q-171 · Phase 19 · Previews without the app open: draw the map once, keep the shadows?

The abbey's 21 s without object colours are explained (`docs/behavior/perf-objects.md`): the hidden app
draws each map twice, and computes about 5,300 long shadows anew each time. Tried in a throwaway build, the
first preview of the whole abbey falls from 24–26 s to 14 s, the second from 12–14 s to 9 s.

Options: **(a)** do both: the hidden app does not draw its editor view, and shadows, outlines and coloured
copies are kept between previews and exports (**recommended**; nothing may look different, checked pixel by
pixel). Keeping the shadows should also help exports and previews in the open app (not measured);
**(b)** only leave out the editor view: smaller, less gain; **(c)** leave it.

Raised by: agent, 2026-12-12.

**Decided** 2026-12-12 (maintainer): (a).

### Q-170 · Phase 19 · Step 1 is done, its time goals are missed: go on with the shader?

The first preview of the abbey takes 24–26 s instead of 63–66 s, and colours of objects add about 4 s of
that (before: 32 s). With 1,268 different colours they add 6–8 s (before: 19–23 s). The goal for both was 3 s.
The pixels are the same.

Options: **(a)** accept step 1 and set the goals to what was reached; then look at the 21 s the abbey takes
without any object colours, which is now the larger part (**recommended**); **(b)** build step 2, colours in
the shader for objects: no copies at all, but colours exist twice in the code, a few pixels differ and
drawing costs more.

Raised by: agent, 2026-12-12.

**Decided** 2026-12-12 (maintainer): (a). The shader is not built.

### Q-169 · Phase 19 · Faster copies first, or the shader right away?

Q-166 decided to recolour in a shader as its own task. Measuring for the plan showed that the copies are
slow because of one loop in `recolorPixels` that makes arrays for every pixel. Written without them it took
0.8 s instead of 5–8 s for the 406 copies of the maintainer's largest map, with exactly the same pixels.

Options: **(a)** step 1 of [phase-19-many-colours.md](phase-19-many-colours.md) only (the faster loop, each
image decoded once), then measure and decide whether the shader is still worth it (**recommended**: small,
nothing looks different); **(b)** both steps; saves the memory of the copies as well, but colours then exist
twice and a few pixels differ; **(c)** leave it as it is.

Raised by: agent, 2026-12-12.

**Decided** 2026-12-12 (maintainer): (a).

### Q-168 · CI · The nightly mutation tests have never got past their first test run

All three scheduled runs so far (2026-12-10 to 2026-12-12) stopped after about a minute: Stryker first
runs all tests with its changed code, which is slower, and each time another test passed Vitest's
default limit of 5 s (the tile codec, the brush preview property, scattering on a full map). So there
is no mutation score yet. The normal CI is green.

Options: **(a)** a Vitest configuration only for the mutation run with a limit of 60 s; the tests and
their limits in `pnpm check` stay as they are (**recommended**). The scatter test also checks for 5 s
itself and may need to be left out of that run; **(b)** leave it until the time limits of the other two
slow tests are looked at; **(c)** switch the nightly run off.

Not known yet: whether all 11,826 changes can be tested within the time GitHub allows for one job.

Raised by: agent, 2026-12-12.

**Decided** 2026-12-12 (maintainer): (a). `vitest.mutation.config.ts` sets 60 s for the mutation run only.
Two tests that measure time are left out of it (`MUTATION_RUN`): scattering on a full map, and the union
of many long shadows, which took more than 60 s there. Stryker's own limit for its first run is 30
minutes instead of 5. Checked locally: the first run passes (668 tests, 1 min 53 s). Still open: whether
the whole run fits into the job's 120 minutes; the next nightly run shows it.

### Q-166 · Rendering · Many slightly different object colours make a map slow to draw

Found while building a real map through MCP (abbey ruins, 152 × 102 cells, about 7,900 elements): a
script gave every bush its own random `adjust`, as a person might to make a forest look natural. The
app (`tauri dev`, debug build) then did not answer `render_preview` within 30 s, several times in a
row, and its web process held 4.4 GB of memory.

Measured on one layer of that map: 1,268 bushes from 31 images, first preview of 2000 px in a fresh
hidden app (debug build), starting the app included, two runs each:

| Colours                        | Different copies | First preview  |
| ------------------------------ | ---------------- | -------------- |
| none                           | 31               | 8.9 s, 4.7 s   |
| three fixed `adjust` values    | 93               | 8.5 s, 5.6 s   |
| an own `adjust` for every bush | 1,268            | 26.7 s, 28.1 s |

Cause: `TextureCache.colored` (`packages/render/src/textures.ts`) keeps one copy per image and exact
colour (`recolorKey`). `#decodeColored` decodes the image again for each copy and recolours every pixel
on the main thread, and each copy is a texture of its own. Values that nobody can tell apart (hue 7.1
and 7.2) therefore cost a full copy each. How the time splits between decoding, recolouring and
uploading was not measured.

Options: **(a)** round `hue`, `saturation`, `brightness` and `contrast` to small steps for drawing only,
so near-equal colours share a copy (the map keeps the exact values; small change, but the steps must be
small enough not to be seen, and it limits the copies without removing the cause); **(b)** recolour in a
shader, so no copies are needed at all (removes the cause; larger change, and it must match the current
pictures, the colourable part included); **(c)** leave the code and say in `skills/dungeon-design` and in
the tool descriptions that a map should use a few fixed colours per image. Recommended: **(c)** now,
because it costs nothing, and **(b)** as its own task.

Workaround until then: pick each object's colour from three or four fixed values. The finished map has
about 500 different copies and draws normally after the first load.

Raised by: agent, 2026-12-12.

**Decided** 2026-12-12 (maintainer): (c) now, (b) as its own task after 0.18.0 (listed in STATUS.md). The
advice is in `skills/dungeon-design` and in the descriptions of `place_asset` and `update_assets`.

### Q-167 · Rendering · A soft-edged floor below an opening makes the rest of its layer disappear

Found while building a tower with several floors through MCP. The top floor had an opening (bell
shaft) on its layer "rooms"; the layer below it, with terrain, cobbles with a soft edge, bushes and
mood paint, showed only the terrain. Deleting the opening brought everything back.

Smallest case (hidden app, debug build): one layer with terrain, a painted floor with a hard edge, a
painted floor with `edge: {"width": 0.5}` and two bushes; above it a layer with a room and an opening
somewhere else. The terrain and the hard-edged floor are drawn; the soft-edged floor and both bushes
are missing. Without the soft edge everything is drawn, also with mood paint and terrain.

Likely cause: `FloorContent` (`packages/render/src/floor-content.ts`) gives every layer group at or
below an opening an inverse mask (`group.setMask({ mask, inverse: true })`), and a soft-edged floor has
a mask of its own inside that group (`container.mask = shape`). An inverse mask around a normal one
seems to leave the rest of the group masked away. Not proven in PixiJS itself.

What to decide: it is a bug, so it needs a fix with a screenshot test that fails before. Options:
**(a)** cut the openings without a mask around the group, for example with an alpha mask or by erasing
them from the layer's image; **(b)** draw soft-edged floors without a mask of their own, as their mesh
could be cut to the shape (**recommended** to try first: smaller, and one mask less per floor). Other
content with its own mask should be checked at the same time.

Workaround until then: no soft edges on the opening's layer and the layers below it, on that floor.

Raised by: agent, 2026-12-12.

**Fixed** 2026-12-12. Cause, read in PixiJS 8.23 (`StencilMaskPipe`): an inverse mask draws where the
stencil is _not_ 1; a mask inside it then sets the test to _equals_ 1 and leaves it so, which is true
only in the opening. The fix is neither (a) nor (b): the openings are now cut by a normal mask of
everything around them (`exceptOpenings` in `floor-content.ts`), and normal masks nest. This also covers
any other content with its own mask. No inverse masks are left in `packages/render`. Test: "an opening
changes only its own area" in `floors.spec.ts`; no reference image changed.

**Corrected** 2026-12-12, after 0.18.0: the normal mask fills the whole view twice per layer and frame.
With software rendering a frame with openings took 2.5 times as long (two frames: 210–260 ms instead of
82 ms), and tests ran into their time limits; on a graphics card it was not measured. Now it is option
(b): a painted floor with a soft edge is drawn as triangles of its exact shape, without a mask, and
openings are cut by inverse masks again (86 ms). Nothing inside a layer may have a mask of its own.

### Q-165 · Phase 18 · Reference images and reference file

Candidates in `~/Daten/tmp/lumencarta_abnahme_phase18/`.

- **New** (`neu/`): `tracing-under.png`, `tracing-over.png`, `tracing-panel.png`, `scatter-keep-off.png`,
  `scatter-panel-keep-off.png`, `terrain-colors.png`, `terrain-panel-colors.png`, `gradients.png`,
  `gradient-fields.png` (for `apps/desktop/e2e/__reference__/`) and `v22-example.lumencarta` (for
  `packages/core/test/file/__reference__/`).
- **Changed** (`geaendert/`, old and new side by side in `vergleich_*.png`): `select-several-panel.png`
  (button "Gradient…") and `terrain-tool.png` (section "Colours of slot 3").

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** approved as references.

### Q-164 · Rendering · Wall shadows make large merged rooms freeze the app

Found while building a real map through MCP (a crypt of 149 × 72 cells at 256 px, 66 `add_room` calls
that merge into one room with about 450 wall edges, default wall shadow width 0.25). Measured in the
running app (`tauri dev`, debug build):

- `add_room` gets slower with every room that merges: from about 60 ms to 30 s. Then the bridge gives
  up with `app_timeout`, and the script stops.
- The core alone (headless MCP server, 26 similar rooms, no pack textures) takes about 22 ms per room,
  so the time is not in the command.
- Showing the finished layer again: more than 30 s with wall shadows, 77 ms with
  `set_shadow_style {"walls": {"enabled": false}}`.

Cause: `shadeField` (`packages/render/src/water-field.ts`) fills the whole bounding box of the room and
measures every sample against every wall edge. For this room that is about 9 million samples × 450 edges
= 4 billion distance tests, on the main thread, again after each change of the room. Opening such a map
with wall shadows on should freeze the app in the same way (not tried).

Options: **(a)** measure only the samples near each edge, as `edgeField` (`edge-field.ts`) already does, so
the cost grows with the length of the walls (**recommended**; the picture should not change, so the
reference images check it); **(b)** additionally cap the number of samples, as `MAX_SAMPLES` does there,
which saves memory but makes the shadow coarser on very large rooms; **(c)** leave it and tell users to turn
wall shadows off on large maps. With (a), a test with a large merged room should hold the time down.

Workaround until then: turn wall shadows off before building, or hide the layer while rooms are added.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a). A room of that size with 451 edges now takes about 0.25 s
instead of minutes, with the same picture. Large lakes (`waterField`) had the same
cause and got the same fix: 60 cells across with 400 shore edges take 20 ms instead of 4 s.

### Q-163 · Phase 18 · Where saved gradients are kept

Options: **(a)** in the app's settings, for every map (**recommended**); **(b)** in the map file, so each map
has its own list.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a), in the app's settings.

### Q-162 · Phase 18 · How much room an object keeps free when scattering

Options: **(a)** the box of its drawn image; the editor and the MCP server know the image sizes and pass
them on (**recommended**); **(b)** only a distance to its centre, the same for a barrel and a ship.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a), the box of the drawn image.

### Q-161 · Phase 18 · The tracing image in exports

Options: **(a)** a checkbox in the export dialog, off every time; when on, the picture lies under the map
(**recommended**: no purchased picture is passed on by accident); **(b)** never exported.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a), a checkbox that is off every time.

### Q-160 · Phase 18 · How a map refers to its tracing image

Options: **(a)** by its path, stored relative to the map file when the picture lies in the same folder
or below it, else absolute (**recommended**: maps stay small; move map and picture together); **(b)** the
picture is copied into the map file, which makes maps many megabytes large.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a), by its path.

### Q-152 · Phase 7 · Proposal: `scatter_assets` keeps areas free

`scatter_assets` fills a stroke or a shape, but cannot leave anything out ("a meadow, but not on
the path, the mound or the standing stones"). For such a map Claude wrote its own placement loop:
190 single `place_asset` calls, each its own undo step. On 2026-12-12 a mistake in that loop made it run
forever and cost two map builds.

Proposal: an optional `avoid` parameter with

- lines (points and a distance), e.g. 1 cell from a path;
- shapes as in `add_room`, e.g. a forest;
- a distance to objects already on the map (open: which layers count, and whether an object's
  size counts or only its centre).

Without `avoid` the same seed must give the same objects as today. The command already limits its
attempts; its result should also say when it placed fewer objects than the density asks for. The
file format does not change.

Options: **(a)** the command and its MCP tool first, the option in the editor's scatter tool as a
second step (**recommended**); **(b)** both together; **(c)** leave it, the rules for scripts in
`skills/dungeon-design` are enough.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (b), the command, its MCP tool and the editor option together, in phase 18.

### Q-159 · Phase 10 · Reference image of the About dialog

Its text no longer names DungeonDraft packs as what Lumencarta is about (the maintainer, 2026-12-12:
they are one feature, not the main one). Changed: `about-dialog.png`. Candidate:
`~/Daten/tmp/lumencarta_abnahme_about017/`.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** approved as reference.

### Q-158 · Phase 17 · Reference images and reference file

Candidates in `~/Daten/tmp/lumencarta_abnahme_phase17/`.

- **New** (`neu/`): `colors-objects.png`, `colors-surfaces.png`, `floor-edges.png`, `path-looks.png`,
  `select-several-panel.png` (for `apps/desktop/e2e/__reference__/`) and `v21-example.lumencarta`
  (for `packages/core/test/file/__reference__/`).
- **Changed** (`geaendert/`, with old and new side by side in `vergleich_*.png`): `roofs-outline.png`,
  `select-handles.png`, `select-object-panel.png`, `shortcuts-dialog.png`. Only the panels and the list
  of shortcuts differ: "Select similar", the colour sections, the keys J and Y.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** approved as references.

### Q-157 · Phase 17 · What elements align to

Options: **(a)** the element that was selected first, highlighted in the map, as in the mod; after a
selection box, the outer edges of the whole selection (**recommended**); **(b)** always the outer edges
of the selection.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a) the first selected element; after a selection box, the outer edges of the selection.

### Q-156 · Phase 17 · Where "select similar" looks

Options: **(a)** the whole current floor, without locked and hidden layers (**recommended**); **(b)** only
the active layer.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a) the whole current floor, without locked and hidden layers.

### Q-155 · Phase 17 · Picker: key and what happens with objects

`P` is the path tool. Options for the key: **(a)** `J` (**recommended**); **(b)** `P` for the picker and
a new key for paths. A picked object hangs on the pointer and every click places a copy until
Escape (recommended); the alternative is to place one copy only.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a) `J`; a picked object is placed with every click until Escape.

### Q-154 · Phase 17 · How a tint works on images without a colourable part

Options: **(a)** both ways to choose from: "recolour" (grey × colour, as today; stays the default
for objects) and "multiply" (the image's own colours stay visible; default for walls, paths, floors
and doors) (**recommended**); **(b)** only "multiply" for everything, which changes tinted objects in
existing maps.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a) both: "recolour" stays the default for objects, "multiply" is the default for the other kinds.

### Q-153 · Phase 17 · Tinted objects in existing maps

Today a tint colours the whole object. After the fix it colours only the part the pack marks as
colourable, so mixed objects (43 % of the sampled "Colorable" ones) look different in maps that
already tint them. Options: **(a)** the fix applies to all maps (**recommended**: the old look is the
bug); **(b)** old maps keep the old look through a marker in the file.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a) the fix applies to all maps.

### Q-151 · Phase 10 · Reference image of the question about unsaved changes (UI-29)

New in `apps/desktop/e2e/__reference__/`: `unsaved-dialog.png`. Candidate:
`~/Daten/tmp/lumencarta_abnahme_ui29/`.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** approved as reference.

### Q-150 · Phase 10 · Reference images of the outline view (UI-28)

New in `apps/desktop/e2e/__reference__/`: `outlines.png` (two rooms with every kind of door, a
window, a light and an object that blocks light), `outlines-zoom.png` (three times closer) and
`outline-legend.png`. Candidates: `~/Daten/tmp/lumencarta_abnahme_ui28/`.

Raised by: agent, 2026-12-12.
**Decision (maintainer, 2026-12-12):** approved as references.

### Q-149 · Phase 11 · The Foundry module becomes its own project

Before 0.16.0 was published, the maintainer decided that the Foundry module leaves this repository.
A module installed from a Lumencarta release would look for updates here for good. Options: **(a)**
move it first, then publish (**recommended**); **(b)** publish 0.16.0 without it.

Raised by: maintainer, 2026-12-12.
**Decision (maintainer, 2026-12-12):** (a). The module is `MrTheBino/lumencarta-importer` with its
own version; `docs/scene-format.md` is the agreement between the projects.

### Q-148 · Phase 11 · Reference image of the Settings dialog with "Claude (MCP)" (R-04)

`apps/desktop/e2e/__reference__/settings-dialog.png` changes: a new section "Claude (MCP)" at
the bottom. The screenshot test runs in the browser build, so it shows the note that the line
for Claude is in the desktop app. Candidate: `~/Daten/tmp/lumencarta_abnahme_r04/settings-dialog.png`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as the reference.

### Q-145 · Phase 11 · The fresh-install check on Windows and macOS

The phase is done when a fresh install works on each system. Linux: the maintainer. Windows and
macOS: **(a)** the maintainer has a machine or VM for each; **(b)** a CI job installs the built
package and runs the launch smoke test (checks install and start, not building a map by hand),
plus a manual check later; **(c)** release Linux first, Windows and macOS marked as untested.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (b) a CI job installs the built packages on Windows and macOS and runs the launch smoke test; a manual check later.

### Q-147 · Phase 11 · E2E tests on Windows

All-systems CI run of 2026-12-11 (`a5ae051`): Linux and macOS green. On Windows unit and Rust
tests pass; the e2e tests took 34 min (Linux: 6) and 62 of 146 failed, nearly all by timeouts
(the runner has no GPU, Chromium renders in software); 8 map screenshots differed, maybe
half-drawn under that load. Build and smoke did not run. The e2e tests run in Playwright's
Chromium, while the app on Windows uses WebView2 with the machine's GPU.

Options: **(a)** no e2e tests on Windows: unit, Rust, build and the launch smoke test; the
frontend is tested on Linux and macOS, the real Windows look by the fresh-install check (R-06)
(**recommended**); **(b)** all e2e with one browser and longer limits (over an hour); **(c)** a
small subset on Windows.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a).

### Q-142 · Phase 11 · Screenshot tests on Windows and macOS

The screenshot references are made on Linux (one reference set, Q-001). Fonts are now the
same everywhere (ADR-0026), but WebView and software rendering may still differ.

**Measured on macOS (CI run of 2026-12-11, `7dcb3fd`):** 123 of 146 e2e tests pass, among them
**every screenshot of the map canvas**. 21 screenshots of panels and dialogs differ: Chrome on
macOS draws text with CoreText, not FreeType, so the fixed font setup (`e2e/fonts.conf`) has no
effect there. (Two more failures were test faults, fixed: Ctrl+click is a right click on macOS;
a check did not wait for preview images.) Windows: not known yet, the run stopped earlier.

Options: **(a)** on Windows and macOS compare the map canvas screenshots, not the panel and
dialog screenshots (their other checks stay) (**recommended**: the canvas is what Lumencarta
draws, the panels are the system's text rendering); **(b)** no screenshot comparison at all on
Windows and macOS; **(c)** a second set of panel references per system.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) on Windows and macOS only the map screenshots are compared.

### Q-143 · Phase 11 · macOS builds: which Macs

**(a)** one universal DMG for Apple Silicon and Intel (one download, twice the build time)
(**recommended**); **(b)** two DMGs; **(c)** Apple Silicon only.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) one universal DMG.

### Q-144 · Phase 11 · How users of a release get the MCP server

**(a)** `server.js` shipped inside the app; Settings show the line for Claude Desktop / Claude
Code; needs Node (**recommended**: small, one build for all systems); **(b)** a standalone
executable per system (Node SEA) as a Tauri sidecar: no Node needed, larger download, a build per
system; **(c)** only from the repository, as now.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) `server.js` inside the app; Settings show the line for Claude.

### Q-146 · Phase 11 · The first release's version

The app shows 0.14.0 (one minor version per phase so far); the packages say 0.0.0.
**(a)** 0.16.0 (phases 0–16 done) (**recommended**); **(b)** 0.1.0; **(c)** 1.0.0.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) 0.16.0.

### Q-141 · Phase 10 · Reference files of see-through objects (UI-25)

Candidates in `~/Daten/tmp/lumencarta_abnahme_ui25/`:

- `v20-example.lumencarta` (format 20): as v19 with `"opacity": 0.8` on the example crate and
  the version number; nothing else differs.
- `opacity.png` (new): crates at 100, 50 and 20 % with their drop shadows.
- `select-object-panel.png` and `select-handles.png` (changed): the object panel has the new
  Opacity slider.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as references.

### Q-139 · Phase 10 · Reference image of the About dialog (UI-24)

New reference `apps/desktop/e2e/__reference__/about-dialog.png`. Candidate:
`~/Daten/tmp/lumencarta_abnahme_ui24/about-dialog.png`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as the reference.

### Q-140 · Phase 10 · Transparency of objects (UI-25)

Objects get an opacity from 0 to 100 % (100 % as now). Whether DungeonDraft has this is not
measured; it is Lumencarta's own setting. It is a new field of the map format: format 20, with a
migration (old maps: 100 %) and a new hand-written reference `v20-example.lumencarta`.

Where it is set: the selection panel of objects (a slider, for all selected objects in one undo
step), `update_assets` and `place_asset` (`opacity`, 0–1), and `scatter_assets` (a range like
scale). Exports bake it into the image like everything else (dd2vtt and the Foundry scene too).

Questions:

1. **Drop shadow** of a transparent object: **(a)** fades with it (shadow strength × opacity),
   like a pale object that throws a pale shadow (**recommended**); **(b)** stays as strong.
2. **Long shadow** in sun or moon light and **light blocking** (`blocksLight`): **(a)** stay as
   they are; the height (0 = no long shadow) and "Blocks light" decide, as now
   (**recommended**); **(b)** an object below e.g. 50 % casts none.
3. **Tint and opacity together:** **(a)** independent: tint colours, opacity fades
   (**recommended**); **(b)** one colour with alpha ("rrggbbaa").

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** 1 (a) the drop shadow fades with the object; 2 (a) long shadows and light blocking stay as they are; 3 (a) tint and opacity are independent.

### Q-138 · Phase 10 · Reference image of the top bar without the menu's buttons (UI-23)

What is in the menu went from the top bar (maintainer, 2026-12-11). New reference
`apps/desktop/e2e/__reference__/top-bar.png`: the top bar while actions are recorded (Map /
Pack editor, History, "● Recording", zoom, map name). Candidate:
`~/Daten/tmp/lumencarta_abnahme_ui23/top-bar.png`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as the reference.

### Q-137 · Phase 10 · Reference image of the open File menu (UI-23)

New reference `apps/desktop/e2e/__reference__/menu-file.png`: the File menu opened from the new
menu bar. Candidate: `~/Daten/tmp/lumencarta_abnahme_ui23/menu-file.png`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as the reference.

### Q-134 · MCP · `paint_floor` accepts a texture path that does not exist in the pack

While building a map over MCP, `paint_floor` was called with
`{"pack":"FA35TX01","path":"textures/tilesets/simple/Stone_Square_Tiles_Earthy_A.webp"}`; the
real path has one more folder (`.../simple/Stone_Square_Tilesets/Stone_Square_Tiles_Earthy_A.webp`).
The call returned `ok: true` and added the floor element; the mistake only showed in
`render_preview`. This is a silent failure (CLAUDE.md: "No silent failures"). The command
validates only the shape of the reference (`textureRefSchema` in
`packages/core/src/commands/builtin/patterns.ts`), not that the asset exists. Core cannot know
the pack contents, so the check belongs where the catalog is known (MCP server / editor).
Not verified yet: whether the other tools that take a pack texture (`add_room`,
`set_room_style`, `draw_wall`, `place_door`, `place_window`, `place_asset`, `set_terrain_slot`,
`add_light`, ...) behave the same.

Options: **(a)** the MCP layer checks every `{pack, path}` against the loaded catalog before it
runs the command and refuses with a clear error (unknown pack / unknown path, with the closest
matches from the catalog), one shared helper for all tools (**recommended**); **(b)** accept it
but return a warning in `notes`, so maps with packs that are not installed still open and
edit; **(c)** leave it as it is.
With (a), a map that references a pack which is not installed must still be editable: the check
applies only to newly given references.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a); the check applies to newly given references only.

### Q-135 · MCP · `search_assets` matches words inside other words ("table" finds "Vegetables")

`Catalog.searchAll` in `packages/ddpack/src/catalog/catalog.ts` keeps an entry when every query
word is a substring of its haystack (`item.haystack.includes(w)`). The query
`"Tables table wood walnut"` (FA objects) returned 512 hits, the first 30 all
`Basket_Wood_Walnut_Vegetables_*` and `Crate_Wood_Walnut_Vegetables_*`; the tables only came
with the query `"Table_Wood_Walnut"`. For an agent this costs many calls and large results.

Options: **(a)** match words at word starts: split name and path into words at `_`, `/`, `-`,
space and camel case, and let a query word match the start of such a word ("table" matches
"Tables" and "Table", not "Vegetables"); rank whole-word matches first (**recommended**);
**(b)** keep substring matching but rank word-start matches before inner matches; **(c)** leave
it as it is.
Needs a test with the failing query on the mini pack (an asset named like `Vegetables` next to
a `Table`).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a).

### Q-136 · Phase 10 · A classic menu bar (UI-23)

The maintainer asks for a classic menu at the top ("File", "Settings", ...). Today the top bar
has buttons only (Open, Save, Export, Undo/Redo, Packs, Plugins, Settings, Rec, shortcuts,
Map…, Shadows…, Lighting…, Look…, floor below).

Proposed menus (every entry runs the same action as its button or shortcut, with the shortcut
shown next to it):

- **File:** New map, Open…, Save, Save as…, Export…, Record actions, Quit
- **Edit:** Undo, Redo, History, Duplicate, Delete, Mirror
- **View:** Grid, Floor below, Roofs, Fit the map
- **Map:** Map properties…, Lighting…, Shadows…, Look…
- **Settings:** Settings…, Packs…, Plugins…
- **Help:** Keyboard shortcuts, About Lumencarta

Options:

1. **Kind of menu:**
   - **(a)** drawn by the app (HTML) in its dark style, the same on every system, testable with
     the screenshot tests and opened with Alt+letter (**recommended**);
   - **(b)** the system's native menu (Tauri): matches the system (on macOS the menu bar at the
     top of the screen), but light under GTK themes, not visible to the screenshot tests, and
     the browser build has none.
2. **The top bar's buttons:**
   - **(a)** stay for now, the menu is an extra row above them; remove duplicates later if you
     want (**recommended**);
   - **(b)** the menu replaces Open, Save, Export, Packs, Plugins, Settings and the shortcuts
     button; Undo/Redo, Rec and the panel buttons stay.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** 1 (a) a menu drawn by the app; 2 (a) the top bar buttons stay for now. Changed the same day after seeing the menu: what is in the menu goes from the top bar (UI-23).

### Q-133 · Geometry · A long-shadow property test checks a point closer to an edge than Clipper's precision

The property test "every point swept from a wall within its length is in shadow" in
`packages/geometry/test/long-shadows.test.ts` failed once in `pnpm check` (seed -216284326):
a wall almost along the light (2.9° apart), 3 px shadow length. Its parallelogram is 0.15 px
wide; the test point lay 0.0076 px from its edge. Clipper rounds to 0.01 px (CLIPPER_SCALE), so
the point can fall outside. The code is not at fault: the version before UI-16 gives the same
result. The test skips thin parallelograms by their area (`cross × length < 50`), not by how far
the point is from an edge.

Options: **(a)** skip test points closer than 2 Clipper steps (0.02 px) to an edge of the
parallelogram, besides the area rule; the precision the test already uses for the area bound
(**recommended**); **(b)** leave the test as it is (it fails now and then).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a). With the failing seed the test failed before the change and passes after it.

### Q-132 · Phase 10 · Reference image of the export panel with the image size (UI-20)

`apps/desktop/e2e/__reference__/export-panel.png` changes: the panel has the new field "Image
size (longest side)". Candidate: `~/Daten/tmp/lumencarta_abnahme_ui20/export-panel.png`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as the reference.

### Q-131 · CI · Timeouts on a slow runner

After Q-129 the panel screenshots match on CI. The next run (`ba5f98c`) had 9 timeouts in heavy
WebGL tests (sun, roofs, brushes, zoomed walls, floors): the screenshot tests took 8.9 min
instead of 4.5 min in the run before, which had none with the same setup. Options: **(a)** two
browsers at a time on CI, locally six as now (**recommended**: the limits stay); **(b)** a longer
timeout per test on CI (90 s instead of 30 s).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) two Playwright workers on CI.

### Q-130 · CI · New panel references with the shipped fonts (Q-129)

With the UI's own fonts (ADR-0026) the 18 screenshots that show panels change:

- plugins-panel, floor-bar, export-panel, layer-bar, look-panel, mood-tool, pack-confirm,
  pack-editor, packs-panel, roofs-outline, shadow-panel, select-object-panel, select-handles,
  settings-dialog, shortcuts-dialog, lighting-sun-panel, terrain-tool, texture-picker.

Most change slightly: the shipped Noto Sans is hinted differently from the system's, so lines
wrap a little differently (the export panel is 18 px shorter). Visible: the layer bar's eye and
locks are one-colour symbols now, not colour emoji.

The same images came out pixel for pixel with the machine's fonts and with DejaVu only (as on
the CI runner). Candidates: `~/Daten/tmp/lumencarta_abnahme_q129/neu`; old | new side by side
in `vergleich`.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** approved as references.

### Q-129 · CI · CI on GitHub has failed since 2026-12-09

The last green CI run was on 2026-12-09, at the end of phase 4. Since then every push has failed
in the screenshot tests; `pnpm check` is green locally. The run of UI-16 (`066b9e2`) has
19 failures in two groups:

- **16 panel screenshots** (export, layer bar, floor bar, settings, shortcuts, pack editor and
  others) differ in size: on CI they are 8 to 42 px shorter. They were the first screenshots of
  DOM panels. The UI uses the system's default sans font: locally that is Noto Sans; the Ubuntu
  runner has DejaVu Sans, which has other metrics. Map screenshots hide the DOM controls (their
  fonts differ between systems), so they are not affected.
- **3 timeouts** (tiled export with moonlight, terrain brush stroke, mood brush stroke). The
  runner has 4 cores, but Playwright runs 6 workers with software WebGL. Before UI-16 there were
  6 timeouts; the long-shadow fix removed three.

Options for the fonts:

- **(a) Ship a UI font with the app** (Noto Sans, SIL Open Font License, about 0.5 MB): the UI
  looks the same on Linux, Windows and macOS, and CI renders like the local machine. The local
  references should stay as they are, since the local machine already uses Noto Sans; to be
  checked. **Recommended.**
- **(b) Install Noto Sans only on CI** and make it the default font there: the app is unchanged;
  other systems still differ.

For the timeouts: **(a)** on CI as many workers as the runner has cores; locally 6 as now
(**recommended**); or **(b)** longer timeouts on CI.

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) ship the UI fonts (ADR-0026); (a) on CI one Playwright worker per core.

### Q-128 · Roadmap · What next, with every phase but 10 and 11 done?

Phases 0–9 and 12–16 are done and accepted. Phase 10 stays open for UI items from the
maintainer's map building; phase 11's installers and updates are paused. Options:

- **(a) Installers and updates** (phase 11's paused part):
  - signed builds for Linux, Windows and macOS;
  - an update check;
  - the "fresh install on each system" acceptance.

  **Recommended** if a release is wanted soon: it is the last open "Done when" of the roadmap
  outside phase 10.

- **(b) A new phase from the maintainer's wishes** (say which; e.g. more map tools, Foundry
  features, sharing).
- **(c) Pause new work** and collect UI items while building maps (phase 10).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (c) no new work for now; the maintainer builds maps and collects UI items for phase 10.

### Q-127 · Roadmap · What next after phase 16?

Phase 16 is done (P16-08 accepted). Phases 13 and 14 wait only for their acceptance (P13-09,
P14-08); installers and updates are paused. Phase 16 found three small things, not changed
then:

- **(a) The three findings as small items – recommended:**
  - **UI-13:** the settings dialog closes with Escape, like the other panels.
  - **A faster stroke commit:** releasing a very long mood stroke costs 290–330 ms
    (`perf-brushes.md`). The command could take the painted raster tiles instead of painting the
    stroke again, but that is a change to ADR-0014 and needs its own small ADR.
  - **The PixiJS warning:** "textureSource destroyed while still bound" in the `generate_rooms`
    test; older than phase 15, cause unknown.
- **(b) Installers and updates** (phase 11's paused part).
- **(c)** Something else (say what).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted: UI-13, a faster stroke commit (own ADR), the PixiJS warning.

### Q-126 · Phase 16 · What a recording holds

Options: (a) the map at the start and the commands with undo and redo – **recommended**:
deterministic and small, a replay gives exactly the same map; (b) also mouse and key events (the
UI is replayed too, but that depends on screen size and layout).
Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted.

### Q-125 · Phase 16 · MCP tools that click the editor by name

Options: (a) not in this phase; Claude works through the commands, and the names serve the tests
– **recommended**; (b) include `ui_find` and `ui_click` through the live bridge.
Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted.

### Q-124 · Phase 16 · How the brushes are measured

Options: (a) a scripted stroke through the session (`measure_stroke`: one point per frame, the
same path as the mouse) plus the trace of real strokes – **recommended**: Claude can measure on a
large map without a mouse, repeatably; (b) only the trace of real strokes.
Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted.

### Q-123 · Roadmap · What next after UI-12?

Phases 12 and 15 are done; phases 13 and 14 wait only for their acceptance (P13-09, P14-08);
phase 10 stays open for UI items; installers and updates are paused. The rest of Q-121:

- **(a) The live bridge ideas (Q-094)** as a phase – **recommended**: they make the editor
  measurably smooth and the E2E tests sturdier. The phase would cover:
  - a frame trace per brush stroke (are the terrain and mood brushes smooth on large maps?);
  - finding controls by name for tests and agents (tests break less when a panel grows, as the
    roof tool test did);
  - recorded actions for bug reports.
- **(b) Installers and updates** (phase 11's paused part), when you want to release.
- **(c)** UI items from your own map building (say which).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted: a phase for the live bridge ideas (Q-094).

### Q-122 · Phase 10 · Reference files of the posts at wall corners (UI-12)

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_ui12/`:

- `v19-example.lumencarta` (new): format 19; it differs from v18 only by wooden posts on room
  `id-8`.
- `posts-zoom.png` (new):
  - wooden posts on a room's two right corners;
  - stone posts on a free wall at its start, at a right-angled turn and at a slanted turn, turned
    with the outgoing wall.
- `roofs-outline.png` (changed): the room panel in this image has the new "Posts" row (None);
  nothing else changed.

The built-in post images and the default size 0.4 cells are first proposals (Lumencarta's own
design). Options: (a) approve all three – **recommended**; (b) change something first (say what,
e.g. size, colours, or no post at the open ends of free walls).
Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) all three approved.

### Q-121 · Roadmap · What comes after phase 15?

Phase 15 is done; phases 13 and 14 wait only for their acceptance (P13-09, P14-08); phase 10
stays open for UI items; installers and updates are paused. Candidates:

- **(a) Posts at wall corners** as phase 10 item UI-12 (named with the mood reference, Q-109):
  wooden or stone posts where walls meet, from pack objects or built-in ones, set per wall style.
  Small, and it finishes the look of buildings – **recommended**.
- **(b) The live bridge ideas (Q-094)** as a phase:
  - a frame trace per brush stroke;
  - finding controls by name for tests and agents;
  - recorded actions for bug reports.
- **(c) Installers and updates** (phase 11's paused part), when the maintainer wants to release.
- **(d)** Something else (say what).

Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) recommendation accepted: UI-12 posts at wall corners.

### Q-120 · Phase 15 · Reference image of a zoomed roof (exit check)

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase15/`:
`roofs-zoom.png` (new). It is the corner where the L-shaped house's two wings meet (red tiles):
the upper wing's rows of tiles, its ridge across the middle, the valley over the inner corner,
the turned tiles of the other wing and the eave strip at the inner edge. The plan asks for a
zoomed test of small roof details, which the 0.1 % screenshot tolerance would miss in the
overview. Options: (a) approve – **recommended**; (b) another spot or zoom (say which).
Raised by: agent, 2026-12-11.
**Decision (maintainer, 2026-12-11):** (a) approved.

### Q-119 · Phase 15 · Reference files of the roofs (P15-05, P15-07, P15-09)

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase15/`:

- `v18-example.lumencarta` (new): format 18; it differs from v17 only by the hip roof `id-19`
  over room `id-8` on the upper floor.
- `roofs.png` (new), a village corner on grass:
  - an L-shaped house with a hip roof (built-in red tiles): its slopes lit by their direction,
    hips over the corners, a valley over the inner corner;
  - a hall with a gable roof (slate): two slopes and a ridge;
  - a round tower with a pointed thatch roof.
- `roofs-moon.png` (new): the same in moonlight. The slopes are lit by the moon and the houses
  throw long shadows, the roofs' height included.
- `roofs-outline.png` (new): "Roofs" off. The roof is an orange outline, and a click inside
  selects the room.

The look is Lumencarta's own (Q-110): the built-in styles, the tile scale (pack images at 256
pixels per cell) and the shading are first proposals. Options: (a) approve all four –
**recommended**, and tune the look later on real buildings; (b) change something first (say
what, e.g. shading, tile size, or a style's colours).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-11):** (a) all four approved.

### Q-118 · Phase 15 · Which roof shapes Lumencarta offers

Q-110 changed to Lumencarta's own roof layout, so the shapes are ours to choose. In every case the
four pack images are used the same way: `tiles` fills the slopes, running downhill (the
template's thatch has an up and a down); `ridge` follows the ridges, `hip` the hips, and `edge`
the eaves. Each slope is shaded by its direction to the moon or sun, or from a fixed direction
when the sun is off. Options:

- (a) **hip roofs** for any outline drawn like a room: every side slopes up to ridges and hips.
  This is the straight skeleton of the outline, and L, T and U shapes work. Plus **gable roofs**
  for rectangles: two slopes and a ridge along the longer side, with gables at the ends.
  **Recommended:** it covers houses, halls and towers on square plans.
- (b) hip roofs only, for any outline.
- (c) as (a), plus flat roofs (one surface, no ridge).

Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-117 · Phase 15 · Reference image of the pack editor with roof styles (P15-11)

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase15/`:
`pack-editor.png` (changed). The kind list on the left has a new last entry, "Roof styles"; the
buttons below it move down one row. Nothing else changed. Options: (a) approve – **recommended**;
(b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-116 · Phase 15 · Reference files of the moon and sun light (P15-05, P15-08, P15-09)

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase15/`:

- `v17-example.lumencarta` (new): format 17 (ADR-0023). It differs from v16 only by
  `lighting.sun` (the moon values, switched off) and `height: 1` on the crate.
- `sun-moon.png` (new): the portal scene on grass in moonlight. The buildings throw long shadows
  to the lower right; a tall crate (3 cells) and a table (0.75) on the open ground top right; a
  barrel in the round tower's shadow.
- `sun-zoom.png` (new): zoomed on the crate's and the table's shadows; the objects themselves
  stay lit.
- `lighting-sun-panel.png` (new): the Lighting panel's "Moon or sun" section.
- `select-object-panel.png`, `select-handles.png` (changed): the object panel's new "Height" row
  (default 0.75 for a crate, "Default" button); nothing else changed.

A pixel test checks the light without an image: in a wall's shadow the background × ambient,
outside it and through a window × (ambient + moon), ±2. The tiled export equals the one-pass
export. Options: (a) approve all six – **recommended**; (b) change something first (say what,
for example the moon preset's values).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) all six approved.

### Q-115 · Phase 15 · Object height for long shadows

Options: (a) a default per kind of object, from the pack folder (trees tall, furniture low), plus
an override per object – **recommended**; (b) one height for the whole map.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-114 · Phase 15 · Roofs in PNG and dd2vtt

Options: (a) off by default, because players need to see inside; an export option turns them on
– **recommended**; (b) on by default. The `.lcscene` always has roofs (foreground image).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-113 · Phase 15 · Object drop shadows while the sun is on

Options: (a) they follow the sun's direction and take their length from it – **recommended**;
(b) they stay independent of the sun.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-112 · Phase 15 · Where the sun or moon shines

Options: (a) everywhere that no wall, roof or object shades – **recommended**: a roofed house is
dark inside because its roof shades it, a ruin without a roof is lit; (b) only outside rooms.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-111 · Phase 15 · Which roof shapes

Options: (a) the shapes DungeonDraft's roof tool offers, measured in P15-01 – **recommended**;
(b) hip roofs only for a start.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.
**Superseded (2026-12-10):** without the DungeonDraft measurement (Q-110 changed), (a) has no
basis; the shapes are decided anew in Q-118.

### Q-110 · Phase 15 · How pack roof styles are laid out

Options: (a) exactly as DungeonDraft lays out `tiles`, `edge`, `ridge` and `hip` (measured in
P15-01) – **recommended**: the pack styles are drawn for that layout; (b) a layout of Lumencarta's
own.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.
**Changed (maintainer, 2026-12-10):** (b), Lumencarta's own layout: "DungeonDraft is not that
good" at roofs, and its roof tool is not measured. P15-01 is dropped; the roof look is judged on
screenshots like the moon and sun light.

### Q-109 · Roadmap · What comes after phase 14?

Phase 12 is done; phases 13 and 14 wait only for their acceptance (P13-09, P14-08); phase 10
stays open for UI items; installers and updates are paused. The roadmap has no further phase.
Candidates, all named as "out of scope" or "later" in earlier phases:

- **Roofs:** a roof per building that hides the inside until a token enters. P12-01 already
  measured how Foundry V14 does it (the level's foreground image, or a ceiling region with
  placement "top", docs/behavior/foundry-levels.md), so the export side needs no new
  measurement. Out of scope in phase 12, named in phase 13 (tool 5).
- **Directional moon or sun light with long shadows** (phase 13, tool 3): shadows of walls and
  objects cast in one direction, baked into the image.
- **Posts at wall corners** (phase 13, tool 6).

Options: (a) a phase 15 "Roofs and directional light" with the first two – **recommended**: both
finish the look of buildings, and roofs use what P12-01 measured; posts stay a phase 10 UI item;
(b) only roofs; (c) only directional light; (d) something else (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted: phase 15 "Roofs and directional light".

### Q-108 · Tests · The pack editor's "new version" test is close to its time limit

`e2e/pack-editor.spec.ts` › "a new version: …" took 9–21 s alone (3 runs, 2026-12-10) and once
ran past its 30 s limit in the full `pnpm check` (at the `pack-confirm.png` screenshot); the
retry without changes passed. The other pack editor tests take 5–12 s. Nobody has measured yet
where the time goes. Options: (a) measure which step is slow (opening the pack, the screenshot's
wait for a stable image) and make that step faster, without changing what the test checks –
**recommended**; (b) leave it and watch whether it fails again.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted.

### Q-094 · Later phase · Ideas for the live bridge from storytold's `craft-automation`

storytold's `craft-automation` crate (Rust, Apache-2.0, v0.1.0) drives its apps from tests and
agents. Three of its ideas would help Lumencarta's live bridge and e2e tests:

1. **Frame trace per gesture:** every frame of a brush stroke or drag as a row, with percentiles
   per gesture. Measures how smooth the terrain and mood brushes are on large maps instead of
   judging by eye.
2. **Find controls by name:** look up a control by name and role in the accessibility tree
   (`ui.find`) instead of by screen coordinates, so e2e tests and agents survive layout changes.
3. **Recorded actions:** record a sequence of user actions and play it back, for bug reports and
   repeatable tests.

Only the ideas, no dependency: Lumencarta stays TypeScript/Tauri (no Rust rewrite).
Options: (a) keep as a note and plan them into a later phase when a need shows up (for example
when brush performance is in question) – **recommended**; (b) plan one of them now (say which).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) recommendation accepted: kept as a note, planned into a later phase when a need shows up.

### Q-107 · Tests · Fewer parallel browsers in the screenshot tests

With 108 tests, the full parallel run (Playwright's default: half the cores, 8 browsers, each
rendering in software) drives the load to over 50 on 16 cores; single tests then run into their
30 s limit now and then (seen 2026-12-10 in `generate_cave`, the asset drag and the pack editor),
and pass alone. With 6 workers the whole run takes the same 1:49 and had no such failures. Options:
(a) set `workers: 6` in `playwright.config.ts` – **recommended**; (b) keep the default.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a): `workers: 6`.

### Q-106 · Phase 14 · Images of saving a new version, the pack editor and the Packs panel

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase14/`:

- `pack-confirm.png` (new): saving a new version of an opened pack – the version is unchanged, one
  asset removed, one renamed; "Raise to the next version and save", Cancel, Save anyway.
- `pack-editor.png` (changed): the header now has "Try on the map" and the version buttons (+.1,
  +.1.0, +1).
- `packs-panel.png` (changed): "Add pack…" next to Reload; the hint says DungeonDraft packs are
  never copied.

Options: (a) approve all three – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-105 · Phase 14 · Reference image of the pack editor

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase14/`:
`pack-editor.png` (new): the pack editor with a new pack "Dark Forest" – name, author, ID, version,
licence filled in; kinds on the left with counts; two objects selected in the grid; the details on
the right; the problem list at the bottom.

Options: (a) approve – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-104 · Tests · The scatter property test exceeds its time limit again

Seen once before (phase 11, 5.4 s against the 5 s limit) and again on 2026-12-10 under the full
parallel run with coverage. Alone it takes between 77 ms and 1.6 s depending on the random input:
some generated strokes cost over 20 times more than others. Options: (a) first find which inputs
are slow – it may be a real slowness of `scatter_assets` with large brushes that users would hit
too – then decide – **recommended**; (b) give this property test an explicit longer limit; (c)
generate smaller inputs.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted: find the slow inputs first, then decide.
**Result (agent, 2026-12-10):** `scatter_assets` itself is fast (at most 10 ms, even for 359
objects). The time was the test's own checks: one `expect` per pair of objects, about 64,000 calls
in one case. The checks now compute the farthest object and the closest pair in plain loops and
assert once each (equally strict, with the object or pair in the message): 16–25 ms instead of up
to 1.6 s. No limit or input range changed.

### Q-103 · Phase 10 · Reference file of format 16 and the image of soft paths (UI-11)

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_ui11/`:

- `v16-example.lumencarta`: differs from v15 only in the version and the example trail's
  `fadeEnd: 512` and `softEdge: 0.3`.
- `path-soft.png` (new): on grass, a hard trail, a trail fading in and out with soft sides, and
  cobbles fading out at the end.

Options: (a) approve both – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-102 · Phases 12 to 14 · Order

Phase 12 waits for the Foundry measurement (P12-01), phase 13 for the maintainer's acceptance
(P13-09). Options: (a) start phase 14 now and finish 12 and 13 when the measurement and the
acceptance arrive – **recommended**; (b) first finish 12 and 13.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-101 · Phase 14 · MCP tools for packs

Options: (a) in this phase: `create_pack`, `add_pack_assets`, `tag_pack_assets`, `check_pack`,
`save_pack` on the open draft, so Claude can sort an artist's folder of images into a pack –
**recommended**; (b) later.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-100 · Phase 14 · Signing packs

A signature would prove that a pack comes from its artist and was not changed. Options: (a) not
now; licence and homepage in the pack, a signature later if artists ask for it – **recommended**;
(b) sign with a key of the artist in this phase (key handling, a place to publish keys).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-099 · Phase 14 · What a pack needs before saving

Options: (a) name, ID, version, author and licence are required; description, homepage and cover
optional – **recommended**; (b) only name and ID required (licence and author could be missing in
shared packs); (c) everything required.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-098 · Phase 14 · Pack IDs for shared packs

Maps find assets by pack ID and path, so an ID must stay the same for the life of a pack and must
not clash with another artist's. Options: (a) `author-pack` in lowercase with dashes (e.g.
`mira-dark-forest`), suggested by the editor from author and name, fixed once saved – **recommended**;
(b) any ID the artist types; (c) a random ID (unique, but meaningless in map files).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-097 · Phase 13 · Images of the mood brush and the Look panel

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase13/`:

- `mood-paint.png` (new, zoomed): gloom painted along the walls of a room and a blood stain.
- `mood-tool.png` (new): the mood brush panel (Darken, Tint, Lighten, colour, Erase, sliders).
- `look-panel.png` (new): the Look panel with the gloom preset.

Options: (a) approve all three – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-096 · Phase 13 · Reference file and images of the look

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase13/`:

- `v15-example.lumencarta` (changed): only the "gloom" values (variant C) differ from the approved
  file.
- `mood-gloom.png` (new): the night scene on rocky ground with the gloom look: cool grey
  surroundings, warm saturated lights with a glow, a cold light that stays blue, darker edges.
- `mood-glow.png` (new, zoomed): the glow of the fire (glow 2), stopped by the wall.

Options: (a) approve all three – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-095 · Phase 13 · Tolerance of tiled export with a look

Exported in tiles and in one pass, the plain image differs by at most one rounding step per
channel (Q-029). With the "gloom" look, 5 of 2.46 million colour values differ by 2 steps (with and
without glow, at the same places: one edge in the image, not along tile borders); a seam would
differ by far more along whole tile edges. The grading's contrast (1.15) and saturation amplify the
one step. Options: (a) for exports with a look allow at most 2 steps, with the same limit of
< 0.1 % differing values – **recommended**; (b) keep 1 step and find a way to grade before
rounding (the light map is half-float per tile; the difference starts before the grading).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a): at most 2 steps for exports with a look.

### Q-093 · Phase 13 · Reference file of format 15

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase13/`:
`v15-example.lumencarta`. Against `v14-example.lumencarta` it differs only in the version (15),
the map's `look` (the "gloom" preset), `glow: 1.5` on light `id-15` and the mood paint `id-18`
(darken, a soft stroke along the room's top wall).

Options: (a) approve – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-092 · Phases 12 and 13 · Work on phase 13 while phase 12 waits

Phase 12 waits for the Foundry V14 measurement (P12-01); its editor part is done. Options: (a)
start phase 13 now and finish phase 12 when the measurement arrives (an exception to "one phase at
a time") – **recommended**; (b) wait.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-091 · Phase 13 · Mood paint in its layer or above everything

Options: (a) part of its layer: drawn in layer order, lit and graded like the rest; gloom lies on
the floor and under objects of higher layers – **recommended**; (b) one overlay above the finished
image (would also darken lit candles and objects).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-090 · Phase 13 · Resolution of the mood brush

Options: (a) 8 × 8 pixels per cell, twice the terrain's, fine enough for grime along walls –
**recommended**; (b) the terrain's 4 × 4 (smaller files, only soft large patches).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-089 · Phase 13 · Where the glow comes from

Options: (a) from the lights: a soft additive halo per light, its strength from the light's
intensity and colour, adjustable per light – **recommended** (only light sources glow); (b) a bloom
of every bright pixel of the image (white floors, paper and pale objects would glow too).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-088 · Phase 10 · Reference image of UI-9 (merged rooms keep their floors)

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase10_ui9/`:
`merge-floors.png` (new): a flagstone room and a wooden room joined by a corridor with a cave
floor (doors kept); after the merge each part still shows its own floor.

Options: (a) approve – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-087 · Phase 10 · Reference image of UI-8 (a corridor keeps the doors)

Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase10_ui8/`:
`keep-doors.png` (new): two rooms with a door each, a corridor drawn by mouse with the room tool
from door to door; both doors stay, in wall pieces across the openings.

Options: (a) approve – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-086 · Phase 12 · Reference images of the floor bar

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase12/`:

- `floor-bar.png` (new): three floors, top first, the middle one active, with "+ Above",
  "+ Below", "Remove"; under it the layers of the active floor.
- `layer-bar.png` (changed): with one floor, a single row on top ("Floor", its name, "+▲",
  "+▼"); the floor's name left the layer header.

Options: (a) approve both – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-085 · Phase 12 · Reference file of format 14, the name `close_opening`, images of P12-04

(1) Candidate (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase12/`:
`v14-example.lumencarta`. Against `v13-example.lumencarta` it differs only in the version (14),
the stairs `id-16` (ground floor, 1 × 2 cells at cell 3,3, leading to the upper floor) and the
stairwell opening `id-17` (upper floor, the same rectangle). (2) The MCP tool that closes an
opening again is called `close_opening` instead of the planned `cut_opening`, because "cut" reads
like making an opening. (3) Reference images of P12-04, in the same folder:

- `floors-below.png`: the upper floor active; the ground floor shows faintly around it and fully
  in the stairwell over the stairs; a gallery hole over empty ground shows the background.
- `floors-below-off.png`: the same with "Floor below" off: only the stairwell shows the stairs.
- `floors-connections.png` (zoomed): Lumencarta's own look of a trapdoor, stairs and a ladder.

Options: (a) approve the reference file, the name and the three images – **recommended**; (b) change something first
(say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-084 · Phase 12 · Tool names "floor" or "level"

Options: (a) keep the existing floor names (`add_floor`, …) and add `add_connection`,
`add_opening`, `export_foundry_scene`; "level" stays Foundry's word – **recommended**; (b) rename to
the roadmap's `add_level`, `set_active_level`, `connect_levels` (old names as aliases).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-083 · Phase 12 · Light through openings between floors

Options: (a) light is baked per floor only; light from a lower floor through an opening is left to
Foundry at play time – **recommended**; (b) bake light from the floor below into openings and the
area around them (needs a model of light between floors).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-082 · Phase 12 · How a map with floors gets into Foundry

Options: (a) our own Foundry module imports a `.lcscene` package (images and scene data) and
creates the scene with levels, walls, lights and stairs in one step – **recommended** (the roadmap
makes the module mandatory here); (b) only a scene JSON and images, which the user uploads and
imports by hand; (c) one dd2vtt per floor and the user builds the levels in Foundry.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-081 · Phase 12 · Height of a floor

Foundry levels have an elevation range; Lumencarta floors have none yet. Options: (a) one story
height for the whole map, default 4 cells (Foundry's default level height), floor _i_ spans
_i_ × height to (_i_ + 1) × height – **recommended**; (b) a height per floor (more flexible, more to
set); (c) leave elevations to the user in Foundry.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-080 · Phase 11 · Reference images of the settings, the shortcuts overview and the Plugins panel

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase11/`:

- `settings-dialog.png` (new): folders, autosave, size of new maps, grid and snap at start.
- `shortcuts-dialog.png` (new): the overview of keyboard shortcuts, grouped (the reference will be
  the dialog at the test's window size).
- `plugins-panel.png` (changed): Install…, Install folder…, a box to switch each plugin off and on,
  Remove.

Options: (a) approve all three – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-079 · Phase 11 · Small items and the Foundry module

(1) Cutting a room also cuts the pattern fills on the same layer in that shape – **recommended**.
(2) A git hook that refuses commits while `pnpm check` fails – **recommended** (adds about a
minute per commit). (3) L corners of free walls stay "one wall runs through"; mitred corners only
if the maintainer prefers them. (4) The optional own Foundry module moves to phase 12, where it is
needed for levels anyway – **recommended**.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-078 · Phase 11 · Plugin manager

Options: (a) install from a `.lcplugin` file or a folder chosen in the app, permissions confirmed
at install, switch off/on, update by installing a newer version, remove; installing only by the
user in the app, not through MCP – **recommended**; (b) also let Claude install plugins through
MCP (convenient, but a plugin could be installed without the user looking at it).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-077 · Phase 11 · Crash reports

Options: (a) local only: a log file and a notice with the folder on the next start; nothing sent
– **recommended**; (b) also an optional upload (needs a server and a privacy notice).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-076 · Phase 11 · Where autosave writes

Options: (a) a separate recovery file in the cache folder, offered back after a crash; the user's
own file changes only on Save – **recommended**; (b) save into the user's file every few minutes
(like some editors; a mistake is saved too). Default interval 2 minutes, switchable in Settings.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-075 · Phase 11 · Editable shortcuts

Options: (a) a fixed, documented set with an overview in the app; editing later if needed –
**recommended**; (b) editable shortcuts now (a settings page, conflicts, reset).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** recommendation accepted.

### Q-074 · Roadmap · Removing the import of DungeonDraft maps

The maintainer (2026-12-10): the app shall not import original DungeonDraft maps
(`.dungeondraft_map`); "complete import" leaves phase 11. Today the importer
(`packages/export/src/import/dungeondraft-map.ts`) is used by the app (Import… button), the MCP
tool `import_dungeondraft_map`, the session op `importDungeondraft`, and by our verification:
`pnpm dd-compare` and `test-packs/dd-dd2vtt.packs.test.ts` import the maintainer's DungeonDraft
samples to compare walls, terrain, lights and dd2vtt with DungeonDraft's own exports (CLAUDE.md:
"DungeonDraft is the reference").

Options: (a) remove it from the app and from MCP (button, tool, session op, docs), keep the reader
only as an internal measuring tool for the comparisons, never shipped – **recommended**; (b) remove
it completely, comparisons included (behaviour can then only be compared by eye on images).

Open as well: "dd2vtt ja" – does the app keep only the **export** of dd2vtt (as now), or shall it
also **import** dd2vtt files (walls, doors, lights and the image of a map made elsewhere)?
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a): removed from the app and from MCP; the reader stays an
internal measuring tool (dependency-cruiser rule `no-dungeondraft-map-import`). dd2vtt: export
only, no dd2vtt import.

### Q-073 · Phase 10 · Reference images of clean wall junctions (UI-7)

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase10/q073/`:

- `wall-junctions.png` (new): a room with inner free walls: tees on the room wall and on a free
  wall, a corner, a crossing and a free end with its cap.
- `wall-junction-tee.png`, `wall-junction-room.png`, `wall-junction-corner.png` (new): the same
  junctions zoomed in five times.
- `generate-rooms.png` (changed): the generated door walls no longer show end caps where they meet
  the room walls.
- `overview-before-after.png`: the junctions before (top) and after (bottom), for comparison (not a
  reference).

Options: (a) approve all five – **recommended**; (b) change the look first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-072 · Phase 10 · Reference files for UI-3 to UI-5

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase10/`:

- `v13-example.lumencarta`: the example map in file format 13; differs from
  `v12-example.lumencarta` only in `"version": 13` (maps gained the optional `packs`).
- `packs-panel.png` (new): the map uses one of two packs, a notice for an object from the
  switched-off pack with "Switch on", "All on", "All off", search, a box per pack.
- `room-pattern-floors.png` (new): left a room whose floor is a pack pattern (UI-4), right a room
  with a pattern fill over its floor and under its walls (UI-5). The patterns are self-made test
  images (128 px, so two repeats per cell).

Options: (a) approve all three – **recommended**; (b) change something first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved.

### Q-071 · Phase 10 · Reference files for UI-1 and UI-2

Candidates (not in the repository) in the maintainer's `tmp/lumencarta_abnahme_phase10/`:

- `v12-example.lumencarta`: the example map in file format 12; differs from
  `v11-example.lumencarta` only in `"version": 12` (layers gained the optional `locked`).
- `terrain-tool.png` (changed): the terrain panel with the texture picker button instead of the
  filter field and drop-down.
- `texture-picker.png` (new): the picker window of the room floor (recently used, "No floor",
  built-in and pack groups).
- `layer-bar.png` (new): three layers, the top one active, "Layer 2" hidden, "Main" locked.
- `overview-*.png`: the whole editor for context (not references).

Options: (a) approve all four as references – **recommended**; (b) change something first (say
what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a) approved. (The picker reference shows "no image" on
the mini pack's tile, whose file the test pack does not contain.)

### Q-070 · Roadmap · Where the UI improvements go

The maintainer wants many UI improvements; phase 10 (polish and release) had only shortcuts and
settings. Options: (a) a UI phase of its own before the release – **recommended**; (b) put them
into phase 10; (c) after the release.
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** (a). Phase 10 is now "User interface"; release becomes
phase 11, multiple floors phase 12. References in plans and ADRs were renumbered; resolved
questions keep their original wording (their "phase 10" means the release phase, now 11).

### Q-069 · Phase 9 · Reference image of the Plugins panel

New UI (P9-12/P9-13): the Plugins panel with the three example plugins (Export JSON, Random
traps, My plugin) and the form of "Scatter traps" opened: a layer select, the asset as JSON, count,
minimum distance, rooms, scale and seed, prefilled from the plugin's example. Candidate image (not
in the repository): `plugins-panel-candidate.png` in the phase 9 acceptance folder. After approval
it becomes `apps/desktop/e2e/__reference__/plugins-panel.png` with a screenshot test in
`example-plugins.spec.ts`.
Options: (a) approve as reference – **recommended**; (b) change the panel first (say what).
Raised by: agent, 2026-12-10.
**Decision (maintainer, 2026-12-10):** approved as reference.

### Q-068 · Phase 9 · Style presets: look and reference image

Four presets (`packages/core/src/styles/presets.ts`), all with built-in textures; the light values
are our own design (no DungeonDraft reference): crypt (stone, flagstones, ambient `3a3a48`, candle
light `ffb060` range 3), tavern (wood, ambient `7a7068`, `ffb060` range 4 × 1.2), cave (stone
walls, a new built-in `floor-cave`, ambient `33302c`, torch `ff9a40` range 4), castle (stone,
double doors, ambient `d8d8e0`, `ffe6b4` range 5). Reference
`apps/desktop/e2e/__reference__/style-cave.png`: the generated cave of Q-066 with two lights and
`apply_style` "cave".
Options: (a) approve the presets and the reference; tune values later on screenshots –
**recommended**; (b) change values first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted (presets and reference approved; values tuned later on screenshots).

### Q-067 · Phase 9 · Reference image of a generated room complex

`apps/desktop/e2e/__reference__/generate-rooms.png`: `generate_rooms` over a whole 24 × 16 map
(6 rooms, seed 2, defaults): six rooms one cell apart at least, joined by one-cell L-shaped
corridors along the shortest connections plus one loop, and a wooden door in a short wall at
every corridor mouth that meets a room side square on.
Options: (a) approve as reference – **recommended**; (b) change the look first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-066 · Phase 9 · Reference image of a generated cave

`apps/desktop/e2e/__reference__/generate-cave.png`: `generate_cave` over a whole 16 × 10 map
(seed 4, defaults: fill 0.45, 4 steps, 2 grid squares per cell), drawn with the default room
textures: one connected cave with rounded walls, a rock tongue reaching in from the left and
bays along the edge. (A first version with a wrong automaton rule came out nearly empty inside;
the screenshot shows the corrected rule.)
Options: (a) approve as reference – **recommended**; (b) change the look first (e.g. finer
outline, other defaults).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-065 · Phase 9 · Where plugin code runs and how it changes the map

Options: (a) plugins run in a Web Worker (app) or a `worker_thread` (MCP server); a plugin command
gets a copy of the map and returns a new one, which the host turns into one undoable patch and
validates like any command; file and network only through host calls the user permitted –
**recommended**; (b) plugins send built-in commands only (safer, but generators would need many
steps and could not add new element kinds); (c) plugins run in the main thread (no sandbox; against
the roadmap).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-064 · Phase 9 · Container of the Lumencarta asset pack format

Options: (a) a plain folder with `pack.json`, a binary index, thumbnail atlases and the images,
optionally bundled as one uncompressed archive (`.lcpack`, zip without compression) so single
files can be read by offset without unpacking – **recommended**; (b) one SQLite file with images
as blobs (one file, but a native dependency and large writes); (c) a Godot PCK like DungeonDraft
(no index, no thumbnails; slow for 10,000+ assets).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-063 · Phase 9 · Style presets and pack assets

Presets (crypt, tavern, cave, castle) need textures and objects. Pack assets cannot ship with
Lumencarta. Options: (a) presets use built-in textures and lights, and search the loaded packs for
objects by tags and names (e.g. "sarcophagus", "barrel"); with no pack loaded they leave objects
out and say so – **recommended**; (b) presets list fixed assets of particular packs (only useful
to owners of those packs); (c) built-ins only (no objects).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-062 · Phase 9 · `render_preview` and export without the app

The image needs WebGL; the MCP server is plain Node. Options: (a) the MCP server starts the
installed Lumencarta app in a hidden render mode (no window shown, no editor) and talks to it over
the existing bridge; it ends after a minute without requests – same renderer as the editor, so
images are identical, no new dependency – **recommended**; (b) headless Chromium (Playwright) with
the render package (large download for every MCP user; slightly different WebGL); (c) a native
WebGL for Node (`headless-gl`; native build, WebGL 1 only, PixiJS v8 needs WebGL 2).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-061 · Phase 8/9 · Start phase 9 before phase 8's acceptance in Foundry

P8-09 (acceptance in Foundry V14) is prepared but not done; CLAUDE.md says to work on one phase
at a time.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** start phase 9 now; P8-09 is checked later, and faults found
there are fixed first.

### Q-060 · Phase 8 · Strength of "full light" in Foundry

Foundry's importer sets a light's colour strength to `0.05 × intensity` and nothing else
(`docs/behavior/foundry-lights.md`). "Weak vision light" (default) writes DungeonDraft's
intensity unchanged. For "full light" (meant for images exported without light) the only lever is
a higher intensity. Implemented for now: ten times the intensity (alpha 0.5 at intensity 1).
Options: (a) keep ten times and judge it in Foundry during the acceptance (P8-09) –
**recommended**; (b) another factor; (c) drop the full mode.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted: keep ten times, judge in Foundry during P8-09.

### Q-059 · Phase 8 · Reference images of the light tool and the object panel

- New: `apps/desktop/e2e/__reference__/light-markers.png`: the editor's light markers (a sun in
  the light's colour, above the grid and unlit) with the light tool, at ambient `808080`.
- Changed: `select-object-panel.png` and `select-handles.png`: the object panel gains the
  "Blocks light" checkbox (one row; the rest of the panel moves down). Nothing else changes: the
  map part of `select-handles.png` is identical.
  Proposed images: the test output `select-object-panel-actual.png` and `select-handles-actual.png`
  (`apps/desktop/test-results/select-*`).
  Options: (a) approve and update the two references – **recommended**; (b) change something first.
  Raised by: agent, 2026-12-09.
  **Decision (maintainer, 2026-12-09):** approved; references updated.

### Q-058 · Phase 8 · Reference image of lights in the editor

`apps/desktop/e2e/__reference__/lights.png`: a 12 × 8 cell map at night (ambient `4d4d4d`), a
room with two windows (left, bottom) and a closed door (right), a warm light in the room and a
blue light (intensity 2) outside. Light falls through both windows in cones, not through the door;
the blue light lights the outside of the room's wall. The editor's light map has a quarter of the
map's resolution (Q-055), so the cut at walls is slightly soft; the export is sharp.
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-057 · Phase 8 · Reference file for format 11

`packages/core/test/file/__reference__/v11-example.lumencarta`: format 11 adds lights and the map's
`lighting`; the example map gains the light `id-15` (soft, warm `ffb060`, range 3 cells, in the
room's centre) and the default lighting (ambient white, baked, Foundry mode vision). Compared with
`v10-example.lumencarta` nothing else changes.
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-056 · Phase 8 · Objects that block light

The roadmap marks it optional. DungeonDraft has a `block_light` flag per object.
Options: (a) now: objects with `blocksLight` cast light shadows by their image outline, imported
from DungeonDraft – **recommended**; (b) later (phase 10).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-055 · Phase 8 · Live preview resolution of the light map

Options: (a) the light map at a quarter of the map resolution in the editor (smooth light needs no
detail), full resolution on export – **recommended**; (b) full resolution in the editor too
(slower on large maps).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-054 · Phase 8 · The look of light: DungeonDraft's or our own?

DungeonDraft's shadows were poor, so ours are our own design. For light we can either match
DungeonDraft (measured falloff, colour mixing, ambient), so imported maps look the same, or design
our own look and tune it on screenshots.
Options: (a) measure DungeonDraft's light and match it by default; deviate only where it looks
poor, decided on screenshots – **recommended**; (b) our own look from the start, not compared with
DungeonDraft.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-053 · Phase 7 follow-up · References for painted floor

`apps/desktop/e2e/__reference__/floor-painted.png` (a wooden floor painted inside a hand-drawn
L-shaped wall, one corner erased) and `packages/core/test/file/__reference__/v10-example.lumencarta`
(format 10 adds painted floor; the example map gains the wooden floor `id-14`).
Options: (a) approve as references – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-052 · Phase 7 · Reference image import.png without wall shadows

Imported maps start with Lumencarta's shadows off (they contain hand-made shadows), so the
approved `import.png` loses its wall shadows (about 23,000 pixels along the walls 6–8 levels
lighter, nothing else). Options: (a) regenerate `import.png` – **recommended**; (b) keep shadows
on for imported maps. Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** (a).

### Q-051 · Phase 7 · Reference image of the selection handles

`apps/desktop/e2e/__reference__/select-handles.png`: a selected object with its rotate handle and
four scale handles, the object panel on the left.
Options: (a) approve as reference – **recommended**; (b) change the handles first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-050 · Phase 7 · Occasional screenshot timeouts in the full e2e run

Under load (31–35 tests, 4 workers, software rendering with blur filters), a screenshot test
sometimes fails with "Timeout 5000ms exceeded" while waiting for two equal screenshots, never with
a pixel difference. It happened 3 times in about 15 full runs (different tests each time); the
tests pass alone and in repeated runs. This blocks `pnpm check` now and then.
Options: (a) raise only the screenshot wait (`expect.toHaveScreenshot` timeout) from 5 s to 15 s;
pixel tolerances stay as they are – **recommended**; (b) run e2e with 2 workers instead of 4
(slower check); (c) leave it.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** (a): screenshot wait raised to 15 s, tolerances unchanged.

### Q-049 · Phase 7 · Reference image of the shadow panel

`apps/desktop/e2e/__reference__/shadow-panel.png`: the map's shadow settings (objects off,
strength 80 %, other defaults; walls on).
Options: (a) approve as reference – **recommended**; (b) change the panel first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-048 · Phase 7 · Reference image of the selection panel

`apps/desktop/e2e/__reference__/select-object-panel.png`: the properties panel of a selected
object (image drop zone, rotation 45, scale, mirror on, tint, shadow "None", layer, order and
duplicate buttons, delete).
Options: (a) approve as reference – **recommended**; (b) change the panel first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-047 · Phase 7 · Reference file of format version 9

`packages/core/test/file/__reference__/v9-example.lumencarta`: identical to the approved v8 file
except `"version": 9` (version 9 only adds the optional `wallShadow: "none"` on rooms and walls,
which the example map does not use).
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-046 · Phase 7 · Shadow look and updated reference images

Wall shadows are on by default, so 9 approved screenshots with walls change (import, paths,
portals, portal-tools, rooms-merged, secret-door-marker, terrain, tools-drawn,
walls-angles-curves-corners); new zoomed reference `shadows.png` (default, none and own object
shadow, wall shadow). Options: (a) keep the default look for now, tune it live in the shadow panel
(P7-07), regenerate the 9 references and add `shadows.png` – **recommended**; (b) other defaults.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** (a).

### Q-045 · Phase 7 · Reference file of format version 8

`packages/core/test/file/__reference__/v8-example.lumencarta`: the example map with the default
shadow style (`shadows`) and the crate asset with `mirror: false`, `tint: null`,
`shadow: "default"`. All older references (v1–v7) are migrated in a test: unchanged up to v7, then
the v8 migration adds exactly these values (tested by removing them again).
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-044 · Phase 7 · Where the shadow style lives

Options: (a) per map, with an optional override per object – **recommended**; (b) per floor;
(c) per layer.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-043 · Phase 7 · Scatter as one command

A scatter stroke can create hundreds of objects.
Options: (a) one command `assets.scatter` that creates them all from the stroke, the asset list
and a seed (one undo step, small history entry, repeatable) – **recommended**; (b) one
`asset.place` per object grouped as a transaction.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-042 · Phase 7 · Keys of the select tool

Proposed: tool key **E** (select/edit); in it: drag = move, Shift+drag = box select, handles
rotate and scale, **X** mirror, **Delete** delete, **[** / **]** backward / forward, Ctrl+D
duplicate; scatter tool key **B** (brush).
Options: (a) as proposed – **recommended**; (b) other keys.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-041 · Phase 7 · Default shadow look

Shadows are our own design (maintainer). Proposed defaults, to be judged on screenshots in P7-11:
object shadows towards the lower right (direction 135°), distance 0.08 cells, softness 0.05 cells,
strength 0.45, black; wall shadows 0.25 cells wide inside rooms, strength 0.4.
Options: (a) start with these and tune them on screenshots – **recommended**; (b) other values now.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-040 · Phase 6 follow-up · Reference image of path editing

`apps/desktop/e2e/__reference__/path-edit.png`: a selected path with its control polygon and
point handles after dragging one point, inserting one and removing one.
Options: (a) approve as reference – **recommended**; (b) change the look of the handles first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-039 · Phase 6 · Reference files for water

`apps/desktop/e2e/__reference__/water.png` (a lake with an island and shoreline merged with a
square basin, and a blue pond without shoreline, on sand) and
`packages/core/test/file/__reference__/v7-example.lumencarta` (example map with the pond `id-13`).
Options: (a) approve as references – **recommended**; (b) change the look first (e.g. fewer or
lighter ripple lines).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-038 · Phase 6 · Gap at band corners; corrected tests and references

`wallBand` (walls and paths) left two slivers uncovered at every corner: the outer corner
triangle had its apex on the centre line while the segment quads end at the inner mitre point.
Visible as cracks across paths and dark notches at room corners (also in the approved
`secret-door-marker.png`). Fix: the apex is the inner mitre point; regression test
`packages/geometry/test/wall-band-coverage.test.ts` fails without it. Three area expectations in
`wall-band.test.ts` contained the gap (1962.5 → 1987.5, 1975 → 2000, 3850 → 3950, checked by
hand); `secret-door-marker.png` is regenerated; new references `paths.png` and
`v6-example.lumencarta`.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved (tests corrected, references updated and approved).

### Q-037 · Phase 6 · Reference image of the terrain panel

`apps/desktop/e2e/__reference__/terrain-tool.png`: the terrain tool panel (slots 1–8, slot 3
"Sand" active, texture list with pack filter, size, softness, opacity and fray sliders).
Options: (a) approve as reference – **recommended**; (b) change the look first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-035 · Phase 6 · Reference file of format version 5

`packages/core/test/file/__reference__/v5-example.lumencarta`: the example map with the new
terrain element `id-11` (built-in slots dirt, grass, sand, rock; one soft grass stroke from cell
1,8 to 6,10, stored as one run-length encoded tile). Version 4 files migrate unchanged (test).
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-036 · Phase 6 · Reference image of terrain rendering

`apps/desktop/e2e/__reference__/terrain.png`: 12 × 8 map with built-in terrain: a soft grass
stroke, a hard round sand stroke, a frayed rock stroke, a sand fill with a soft edge, and a room
drawn on top. Weights are interpolated bilinearly between splat pixel centres (as measured).
Options: (a) approve as reference – **recommended**; (b) change the look first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-032 · Phase 6 · Splat resolution

DungeonDraft stores 4 × 4 terrain weights per cell (measured in the sample maps); how soft and
detailed its edges look comes from blending and noise, still to be measured (P6-01).
Options: (a) same resolution as DungeonDraft, so imports and comparisons are 1:1 and memory stays
small (500 × 500 cells: 4 M splat pixels) – **recommended**, revisit if the brush looks coarse;
(b) a finer raster (e.g. 16 × 16 per cell) for sharper brush detail, 16 times the memory.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-033 · Phase 6 · Water in this phase

The roadmap lists water with a shoreline in phase 6; it is its own model, tool and shader.
Options: (a) keep it in phase 6 as the last task (P6-08) – **recommended**; (b) move it to a later
phase so phase 6 ends with terrain and paths.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-034 · Phase 6 · Splat storage in the map file

The splat raster can be large (8 slots, 500 × 500 cells).
Options: (a) inside the JSON map file as 64 × 64 tiles, only tiles that differ from the default,
each run-length encoded and base64 – **recommended** (one file, deterministic, no compression
library); (b) a separate binary file next to the map (breaks the one-file map).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-031 · Reference image of the secret door marker

`apps/desktop/e2e/__reference__/secret-door-marker.png`: a room with a secret door on its left wall
(violet band and diamond, editor only) and a normal door on top, zoomed to fit. The export test
checks that the marker is not in the map image.
Options: (a) approve as reference – **recommended**; (b) change the look first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-030 · Phase 5 · Reference images of the import and export dialogs

`apps/desktop/e2e/__reference__/import.png` (walls, a door and a window imported from a
hand-written DungeonDraft map) and `export-panel.png` (export panel refusing WebP above 16383 px).
Options: (a) approve as references – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-029 · Phase 5 · Tolerance of the tiled-export test

The e2e test `apps/desktop/e2e/export.spec.ts` renders the same map once in one pass and once in
70 px tiles and compares the images. Measured (SwiftShader, 960×640 px): 686 of 2.4 M bytes
differ, **all by exactly 1** (of 255), none at tile seams. The cause is GPU float rounding of the
same geometry drawn at another offset; it cannot be avoided in general. A misplaced, missing or
flipped tile would differ by far more. Separate checks in the same test find a flipped image.
Options: (a) the test allows at most 1 step per channel and fewer than 0.1 % differing bytes –
**recommended**; (b) exact equality (the test fails today); (c) no comparison with the one-pass
image, only checks of seams and orientation.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** (a).

### Q-028 · Phase 5 · Reference file of the dd2vtt export

`packages/export/test/__reference__/export-test-map.dd2vtt`: the dd2vtt of the export test map
(`packages/export/test/helpers.ts`: rectangular room with door, window and secret door, round
room with a door on the curve, angled wall with an open door, closed triangular wall), without
image. Walls and portals of the same code match DungeonDraft's export exactly (test in
`dd2vtt.test.ts`).
Options: (a) approve as reference – **recommended**; (b) change something first.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** approved as reference.

### Q-026 · Phase 5 · Windows and secret doors in dd2vtt

dd2vtt has portals only. DungeonDraft exports windows as ordinary portals (measured), so in
Foundry they become doors.
Options for windows: (a) export as portals like DungeonDraft and check in Foundry how the importer
treats them; a proper window type comes with the own Foundry module – **recommended**; (b) export
windows as walls (blocking movement and sight). Secret doors: (a) export as walls so players
cannot find them by the door icon; proper secret doors with the own Foundry module –
**recommended**; (b) export as normal portals.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-027 · Phase 5 · MCP export without the app

Rendering the map image needs a window until phase 9 (roadmap).
Options: (a) `export_png`/`export_dd2vtt` work while the app runs (live mode) and explain otherwise
– **recommended**; (b) a dd2vtt without image in headless mode.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** recommendation accepted.

### Q-024 · Phase 4 · Secret doors in the map image

A secret door must not give itself away on the players' map. How DungeonDraft draws it is not
measured.
Options: (a) the wall stays continuous (no gap, no door image); Foundry still gets a secret door
via dd2vtt – **recommended**; (b) draw it like a normal door; (c) a subtle marker visible only in
the editor (not in exports).
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** option (a): the wall stays continuous in the map image; exports still carry the secret door.

### Q-021 · Phase 3 · Default walls and floors when no pack provides them

DungeonDraft ships built-in walls, floors and terrain inside its own program file
(`Dungeondraft.pck`, stored in Godot's imported texture format, not as PNG). Many maps use them
(`"uses_default_assets": true`). Lumencarta cannot ship DungeonDraft's built-in assets.
Options: (a) Lumencarta ships a few simple, self-made default walls and floors (free licence), so
rooms work without any pack; packs add more – **recommended**; (b) additionally read the built-in
assets from the user's own DungeonDraft installation, read-only like packs (licence question for
the maintainer; needs a decoder for Godot's texture format); (c) require a pack for walls and
floors.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** option (a): Lumencarta ships a few self-made default walls and floors (free licence); DungeonDraft's built-in assets are not read.

### Q-022 · Phase 3 · Corner style of walls

The roadmap asks for mitred corners ("saubere Ecken (Gehrung)"). DungeonDraft bevels outer
corners: the corner is cut straight across instead of running to a point
([measurement](../behavior/dungeondraft-walls.md)).
Options: (a) bevel by default, like DungeonDraft, so maps look the same and exports match;
offer mitre (with a limit for very acute angles) as a wall setting – **recommended**; (b) mitre
by default as the roadmap says; (c) bevel only.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** option (a): bevel by default like DungeonDraft; mitre (with a limit for very acute angles) as a wall setting.

### Q-018 · Phase 2 · Extract all images, or read them from the packs?

The roadmap says "extract images once into a cache, with thumbnails". The 50 local packs hold
11 GB; extracting all images would double that.
Options: (a) read full images from the packs by byte range, cache only thumbnails (FA ships its
own) – **recommended**; (b) extract every image once into the cache, as worded in the roadmap.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** option (a): read full images from the packs by byte range; cache only thumbnails.

### Q-019 · Phase 2 · Size of assets on the map

Measured: FA assets are authored at 256 px per cell. Not measured: how DungeonDraft sizes assets
of other creators.
Options: (a) draw at `image size × cellSizePx / 256 × scale` and verify against a DungeonDraft
export (phase 5 at the latest) – **recommended**; (b) wait for a DungeonDraft measurement before
placing assets.
Update 2026-12-09: measured on a DungeonDraft export; all three tested objects (incl. a 295 px
Dysonesque image) are drawn at native size × scale at 256 px per cell. Rule (a) is confirmed.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** option (a): draw at `image size × cellSizePx / 256 × scale` (confirmed by measurement).

### Q-016 · Phase 2 · Packs that do not allow third-party software (reopened)

Previous decision (2026-12-09): option (a), load packs without the key. New measurement
([map file](../behavior/dungeondraft-map-and-scale.md)): DungeonDraft 1.2.0.1 writes
`allow_3rd_party_mapping_software_to_read: false` into a map's asset manifest for packs whose
`pack.json` has **no** such key. DungeonDraft itself reads a missing key as "not allowed". Under
that reading, none of the maintainer's 50 packs allows third-party software.
Options: (a) keep the previous decision (load packs without the key; refuse explicit `false`);
(b) follow DungeonDraft's reading: load only packs with `true`, which today means no pack, and
change the product (e.g. creator opt-in, own or freely licensed packs); (c) clarify with pack
creators or their licence terms first, e.g. Forgotten Adventures, and decide per creator. This is
a legal and product decision for the maintainer; the agent makes no recommendation beyond
pointing out that (a) now contradicts DungeonDraft's documented behaviour.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09, confirmed after reopening):** option (a): refuse only packs
with an explicit `false` (clear message naming the pack); load packs without the key. Reason given
by the maintainer: the DungeonDraft developer said on Discord, when the maintainer asked, that the
flag is not meaningful and that pack creators do not use it. (Reported by the maintainer; not
verified by the agent.)

### Q-017 · Phase 2 · Real packs for the phase 2 acceptance

Three packs from different creators, plus one negative test.
**Decision (maintainer, 2026-12-09):** `FA_Objects_B_v3.81` (Forgotten Adventures),
`Skronts-Crypts` (Skront), `HellScape - Military` (HellScape); `PeaPu_Tokens_Cyberpunk_01_Policing`
must be refused (Q-016).

### Q-011 · Phase 1 · File extension for maps

Options: (a) `.lumencarta` – **recommended**, unambiguous; (b) a short extension such as `.lmc`.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** maps use the extension `.lumencarta`.

### Q-012 · Phase 1 · Element commands now or with the first element kind?

Phase 1 has no element kinds yet (assets come in phase 2, rooms in phase 3).
Options: (a) phase 1 builds the element container and ID rules; element commands arrive with the
first kind in phase 2 – **recommended**, no invented test-only kinds in the product; (b) a
simple built-in kind (e.g. a text label) now, to exercise element commands early.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** element commands arrive with the first element kind in phase 2; phase 1 builds the container and ID rules.

### Q-013 · Phase 1 · Default cell size in pixels

DungeonDraft assets are, as far as the agent knows, authored at 256 px per grid cell. This is
not measured yet.
Options: (a) default `cellSizePx = 256`, and measure DungeonDraft's value from a real pack
before phase 2 (`docs/behavior/`) – **recommended**; (b) another default.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** default `cellSizePx = 256`; DungeonDraft's value is measured from a real pack before phase 2 and documented in `docs/behavior/`.

### Q-014 · Phase 1 · MCP tools beyond the roadmap: `open_map`, `save_map`

The roadmap lists `create_map`, `get_map_state`, `undo`, `redo` for phase 1. Without save and
open, Claude cannot persist a map in headless mode.
Options: (a) add `open_map` and `save_map` in phase 1 – **recommended**; (b) wait for phase 9.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** `open_map` and `save_map` are added in phase 1.

### Q-001 · Phase 0 · Screenshot references: one set or one per OS?

Rendering in headless Chromium with software WebGL should look identical on all systems, but
that is not measured yet.
Options: (a) one reference set, fixed tolerance – **recommended**, switch only if measured
differences require it; (b) one set per OS.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** one reference set with a fixed tolerance; switch to per-OS sets only if measured differences require it.

### Q-002 · Phase 0 · How to verify "the app starts on all three systems"?

CI can build on all three, but launching a GUI window in CI is only practical on Linux (Xvfb)
and Windows.
Options: (a) CI build on all three + automated launch smoke test on Linux/Windows + manual check
on macOS by the maintainer – **recommended**; (b) manual check on all three.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** CI builds on all three systems; automated launch smoke test on Linux and Windows; the maintainer checks macOS manually.

### Q-003 · Phase 0 · `exactOptionalPropertyTypes`

Stricter than required by CLAUDE.md; catches `undefined` vs. missing-property bugs in the save
format, but adds friction with some libraries.
Options: (a) enable – **recommended**; (b) leave off.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** `exactOptionalPropertyTypes` is enabled.

### Q-004 · Phase 0 · When does mutation testing (Stryker) run?

Options: (a) nightly scheduled CI job plus on demand – **recommended**; (b) on every PR (slow);
(c) only locally.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** Stryker runs as a nightly scheduled CI job and on demand, not on every PR.

### Q-006 · Phase 0 · Task tracking: repository only, or also GitHub Issues?

Currently tasks live in `docs/plan/STATUS.md` and are claimed by a commit to `main`. This works
for every agent with git only. GitHub Issues would add notifications and discussion, but every
agent then needs `gh` access.
Options: (a) repository only – **current**; (b) Issues mirror the tasks.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** tasks are tracked in the repository only (STATUS.md, claimed by a commit to `main`). Branch protection on `main` must allow the maintainer's and agents' accounts to push claim commits. ADR-0005 accepted.

### Q-005 · Phase 0 · Code of conduct contact

The Code of Conduct needs a contact for reports.
**Decision (maintainer, 2026-12-09):** reports go to mrthebino@gmail.com.

### Q-010 · Phase 0 · Linux-first and local verification

The maintainer works alone for now and only Linux matters at the start. Waiting for CI after each
task slows the work down.
**Decision (maintainer, 2026-12-09):**

- Local verification is the gate: `pnpm check` (lint and all tests) before every commit,
  `pnpm smoke` when the app shell or rendering changed.
- Solo mode: after a green `pnpm check`, commits go directly to `main`; no PR, no waiting for CI.
- CI runs only on Linux after a push, as a safety net that blocks nothing. Windows and macOS run
  only when started by hand (workflow input `all_systems`).
- "Starts on all three systems" is deferred: Windows and macOS are verified before the release
  (phase 10) at the latest.
- Switch to team mode (branch, PR, required CI) when a second person joins.

### Q-008 · Phase 0 · Name check (P0-13)

Is "Lumencarta" free to use (trademark, GitHub name, domain)?
**Decision (maintainer, 2026-12-09):** the name is cleared. The bundle identifier
`org.lumencarta.desktop` stays.

### Q-009 · Phase 0 · Initial screenshot reference

`apps/desktop/e2e/__reference__/grid-10x10.png` (10×10 grid, 70 px cells) was generated by an
agent.
**Decision (maintainer, 2026-12-09):** approved as the reference.

### Q-015 · Phase 1 · Reference files of phase 1

Editor screenshots `apps/desktop/e2e/__reference__/editor-{new-map,grid-hidden,zoomed,10x10}.png`
and the hand-written format reference `packages/core/test/file/__reference__/v1-example.lumencarta`.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-020 · Phase 2 · Reference files of phase 2

`packages/core/test/file/__reference__/v2-example.lumencarta` (format 2, hand-written),
`apps/desktop/e2e/__reference__/assets-dropped-crate.png` and
`apps/desktop/e2e/__reference__/assets-sizes-rotation-placeholder.png`.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-023 · Phase 3 · Reference files of phase 3

`packages/core/test/file/__reference__/v3-example.lumencarta` and
`apps/desktop/e2e/__reference__/{rooms-merged,walls-angles-curves-corners,tools-drawn}.png`.
**Decision (maintainer, 2026-12-09):** approved as references.

### Q-025 · Phase 4 · Reference files of phase 4

`packages/core/test/file/__reference__/v4-example.lumencarta` and
`apps/desktop/e2e/__reference__/{portals,portal-tools}.png`.
**Decision (maintainer, 2026-12-09):** approved as references.
