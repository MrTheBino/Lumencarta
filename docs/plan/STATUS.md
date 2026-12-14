# Status

Task board for the active phase. How to claim and update rows is described in
[CONTRIBUTING.md](../../CONTRIBUTING.md#workflow-for-one-task).

States: `todo` · `claimed` · `in-progress` · `review` · `done` · `blocked`

## Current phase

**Phase 10 – User interface** (Q-070) · implementation plan: [phase-10-ui.md](phase-10-ui.md) ·
plan state: items approved one by one while the maintainer builds maps by hand; the list grows.
UI-1 to UI-7 accepted (2026-12-10); the phase stays open for more items. UI-8 (corridor keeps
the doors): done, reference approved (Q-087). UI-8 correction, UI-9 (merged rooms keep their
floors), UI-10 (short MCP answers, app discovery): done, reference approved (Q-088). UI-11 (soft path
ends): done, references approved (Q-103). UI-12 (posts at wall corners, Q-121): done, references approved (Q-122). UI-13 (Escape closes the modal dialogs, Q-127): done. UI-14 (Map… button highlighted) and UI-15 (path editing hint, extending paths at their ends): done. UI-16 (bug: the app froze on a forest map in moonlight; long shadows cached per object): done. UI-17 (a path selected with the select tool is edited right away): done. UI-18 (texture picker: the search field keeps its width): done. UI-19 (the app always starts maximized): done. UI-20 (export image size; reference approved, Q-132), UI-21 (export progress bar shows), UI-22 (note after saving): done. UI-23 (menu bar; its entries gone from the top bar): done, references approved (Q-137, Q-138). UI-24 (About dialog): done, reference approved (Q-139). UI-25 (transparency of objects, Q-140): done, references approved (Q-141). UI-26 (bug: errors at start from a destroyed light map): done. UI-27 (version in the window title): done. UI-28 (outline view): done, references approved (Q-150). UI-29 (asks before unsaved changes are lost; bug: File → Quit did nothing): done, reference approved (Q-151).

**Phase 11 – Polish** · implementation plan: [phase-11-polish.md](phase-11-polish.md) · plan
state: **approved** (2026-12-10). **Done** 2026-12-10 (installers and updates paused until the
maintainer starts them). Phase 10 stays open for UI items. **Part 2, release builds:** started by
the maintainer 2026-12-11 (unsigned, no automatic updates); plan **approved** (Q-143, Q-144,
Q-146 decided; Q-142, Q-145 (b) decided later). R-01 (one version, 0.16.0), R-02 (Windows and macOS
green in CI) and R-03 (release workflow; dry run green, AppImage starts) and R-04 (MCP server in the app, line for Claude in Settings) done. R-05 (docs/install.md) done; R-06 (fresh-install check) done: .deb, AppImage, Windows installer and DMG pass in CI. `v0.16.0` was never published; the first public release is 0.17.0 (2026-12-12). The Foundry module has its own repository and releases (Q-149; 0.1.0 published 2026-12-12).

**Phase 12 – Multiple floors** · implementation plan: [phase-12-floors.md](phase-12-floors.md) ·
plan state: **approved** (2026-12-10). **Done** 2026-12-10 (P12-09 accepted in Foundry V14).

**Phase 13 – Mood** · implementation plan: [phase-13-mood.md](phase-13-mood.md) · plan state:
**approved** (2026-12-10); worked on while phase 12 waits for P12-01 (Q-092). **Done** 2026-12-11 (P13-09 accepted).

**Phase 14 – Pack editor** · implementation plan: [phase-14-pack-editor.md](phase-14-pack-editor.md)
· plan state: **approved** (2026-12-10); started while phases 12 and 13 wait (Q-102). **Done** 2026-12-11 (P14-08 accepted).

**Phase 16 – Live bridge** (Q-123) · implementation plan:
[phase-16-live-bridge.md](phase-16-live-bridge.md) · plan state: **approved** (2026-12-11; Q-124 to Q-126 decided). **Done** 2026-12-11 (P16-08 accepted).

**Phase 15 – Roofs and directional light** (Q-109) · implementation plan:
[phase-15-roofs-sun.md](phase-15-roofs-sun.md) · plan state: **approved** (2026-12-10; Q-110 to Q-115 decided). **Done** 2026-12-11 (P15-13 accepted).

**Phase 17 – Colours and faster editing** (version 0.17) · implementation plan:
[phase-17-colour-editing.md](phase-17-colour-editing.md) · plan state: **approved**
(2026-12-12; Q-153 to Q-157 decided). **Done** 2026-12-12 (P17-13 accepted; references: Q-158). Released as 0.17.0 on 2026-12-12, the first public release.

**Phase 18 – Tracing image, gradients, terrain colours** (version 0.18) · implementation plan:
[phase-18-tracing-gradients.md](phase-18-tracing-gradients.md) · plan state: **approved**
(2026-12-12; Q-152, Q-160 to Q-163 decided). **Done** 2026-12-12 (P18-11 accepted;
references: Q-165). Released as 0.18.0 on 2026-12-12.

**Phase 19 – Maps with many colours load fast** (Q-166) · implementation plan:
[phase-19-many-colours.md](phase-19-many-colours.md) · plan state: **approved** (2026-12-12; step 1,
then measure and decide, Q-169). **Done** 2026-12-12 for version 0.18.1; the shader is not built (Q-170).

**Version 0.18.2** (2026-12-13), outside a phase: Foundry scenes (Q-173, Q-174, Q-177), floors one by one (Q-178),
quality of WebP images (Q-175), licences in the app (Q-176).

**Version 0.18.3** (2026-12-13), outside a phase: what fades in Foundry: floors of paths or objects only (Q-180),
roofs (Q-181), each house by itself (Q-182). Released on 2026-12-14.

**Phase 20 – Text on maps, One Page Dungeon import** (version 0.19) · implementation plan:
[phase-20-text-import.md](phase-20-text-import.md) · plan state: **approved** (2026-12-14; Q-183 to Q-185 decided).

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P20-01 | ADR-0029 text; samples of the fonts; measure sharpness, speed, line breaks in WebKitGTK (six fonts chosen) | approval | done | agent:claude | main | 2026-12-14 |
| P20-02 | Core: element `text`, commands, format 23 | P20-01 | done | agent:claude | main | 2026-12-14 |
| P20-03 | Render: text, outline, box; tiled export | P20-02 | in-progress | agent:claude | main | 2026-12-14 |
| P20-04 | Desktop: text tool, panel, game master's texts in view and export | P20-03 | todo |  | main | 2026-12-14 |
| P20-05 | MCP: `add_text`, `update_text`, previews and exports; ceilings in Foundry | P20-03 | todo |  | main | 2026-12-14 |
| P20-06 | Importers in the registry, File → Import…, `import_map` | approval | todo |  | main | 2026-12-14 |
| P20-07 | Built-in images `path-steps`, `door-bars` | Q-185 | todo |  | main | 2026-12-14 |
| P20-08 | Read the dungeon file: rooms, doors, columns, water; fuzzing | P20-06, 07 | todo |  | main | 2026-12-14 |
| P20-09 | Numbers, notes and story; compare the three dungeons with their pictures | P20-05, 08 | todo |  | main | 2026-12-14 |
| P20-10 | Skills, website guide | all above | todo |  | main | 2026-12-14 |
| P20-11 | Acceptance: a labelled map and an imported dungeon in Foundry; release 0.19 | all | todo | maintainer | main | 2026-12-14 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P19-01 | `recolorPixels` without arrays per pixel, with both tests | approval | done | agent:claude | main | 2026-12-12 |
| P19-02 | Decode each image once for copies asked for together | P19-01 | done | agent:claude | main | 2026-12-12 |
| P19-03 | Measure both maps in the release build; gate; docs and advice | P19-02 | done (Q-170) | agent:claude | main | 2026-12-12 |
| P19-06 | Find out why the abbey takes 21 s without object colours | P19-03 | done (Q-171) | agent:claude | main | 2026-12-12 |
| P19-07 | Draw once in the hidden app; keep shadows, outlines and copies | Q-171 | done | agent:claude | main | 2026-12-12 |
| P19-08 | Pictures do not depend on earlier ones (Q-172) | – | done | agent:claude | main | 2026-12-12 |
| P19-05 | Release 0.18.1, ordered by the maintainer | P19-03 | done | maintainer | main | 2026-12-12 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P18-01 | ADR-0028 tracing image; measure memory and loading of large pictures | approval | done | agent:claude | main | 2026-12-12 |
| P18-02 | Core: `floor.setTracing`, fitting to the grid | P18-01 | done | agent:claude | main | 2026-12-12 |
| P18-03 | Render and desktop: drawing, panel, two-click fit, missing file, export | P18-02 | done | agent:claude | main | 2026-12-12 |
| P18-04 | MCP: `set_tracing_image`, `tracing` in previews | P18-03 | done | agent:claude | main | 2026-12-12 |
| P18-05 | `avoid` for scattering: command, MCP, scatter tool | Q-152 | done | agent:claude | main | 2026-12-12 |
| P18-06 | Measure exact colours of transparent terrain images; addition to ADR-0027 | approval | done | agent:claude | main | 2026-12-12 |
| P18-07 | Terrain slot colours: core, render, panel | P18-06 | done | agent:claude | main | 2026-12-12 |
| P18-08 | Gradients: core, `recolorPixels`, editor of stops | approval | done | agent:claude | main | 2026-12-12 |
| P18-09 | Saved gradients, built-in ones, import and export | P18-08 | done | agent:claude | main | 2026-12-12 |
| P18-10 | Format 22, skills, website guide | all above | done | agent:claude | main | 2026-12-12 |
| P18-11 | Acceptance: the maintainer rebuilds a map from a picture; release 0.18 | all | done | maintainer | main | 2026-12-12 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P12-01 | Measure Foundry V14 levels (test scene export) | sample | done: measured from the official demo "Restored Keep" (docs/behavior/foundry-levels.md) | agent:claude | main | 2026-12-10 |
| P12-02 | ADR-0020 floors, connections, openings, scene package, module | P12-01 | done | agent:claude | main | 2026-12-10 |
| P12-03 | Core: story height, connections, openings, format 14 | – | done | agent:claude | main | 2026-12-10 |
| P12-04 | Render: floor below, openings | P12-03 | done | agent:claude | main | 2026-12-10 |
| P12-05 | Desktop: floor bar, connection and opening tools | P12-04 | done | agent:claude | main | 2026-12-10 |
| P12-06 | Export: .lcscene package | P12-01, P12-03 | done | agent:claude | main | 2026-12-10 |
| P12-07 | Foundry module lumencarta-importer | P12-06 | done | agent:claude | main | 2026-12-10 |
| P12-08 | MCP tools and skill section | P12-03, P12-06 | done | agent:claude | main | 2026-12-10 |
| P12-09 | Acceptance in Foundry V14 | all | done: accepted | maintainer | – | 2026-12-10 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P13-01 | ADR-0021 look pipeline, format 15 | approval | done | agent:claude | main | 2026-12-10 |
| P13-02 | Core: map.look, presets, setLook, light.glow, format 15 | P13-01 | done | agent:claude | main | 2026-12-10 |
| P13-03 | Render: grading and vignette | P13-02 | done | agent:claude | main | 2026-12-10 |
| P13-04 | Render: glow of lights, tile margin | P13-02 | done | agent:claude | main | 2026-12-10 |
| P13-05 | Core: paint element, stroke/fill/update | P13-02 | done | agent:claude | main | 2026-12-10 |
| P13-06 | Render: paint element with blend modes | P13-05 | done | agent:claude | main | 2026-12-10 |
| P13-07 | Desktop: Look panel, mood brush tool | P13-03–06 | done | agent:claude | main | 2026-12-10 |
| P13-08 | MCP tools and skill section | P13-02, P13-05 | done | agent:claude | main | 2026-12-10 |
| P13-09 | Acceptance: night tavern mood, in Foundry | all | done: accepted 2026-12-11 | maintainer | – | 2026-12-10 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P14-01 | ADR-0022 pack editor, draft, writer | approval | done | agent:claude | main | 2026-12-10 |
| P14-02 | ddpack: PackDraft, checkPack, diffPacks, planPack | P14-01 | done | agent:claude | main | 2026-12-10 |
| P14-03 | ddpack: streaming writer from a plan; property tests | P14-01 | done | agent:claude | main | 2026-12-10 |
| P14-04 | Rust: pack write command, file dialogs | P14-03 | done | agent:claude | main | 2026-12-10 |
| P14-05 | Desktop: the pack editor area | P14-02 | done | agent:claude | main | 2026-12-10 |
| P14-06 | Desktop: check, diff, save, version, use on the map, add pack | P14-04, P14-05 | done | agent:claude | main | 2026-12-10 |
| P14-07 | MCP tools and skill make-a-pack | P14-02, P14-06 | done | agent:claude | main | 2026-12-10 |
| P14-08 | Acceptance: an artist's pack made, shared, loaded elsewhere | all | done: accepted 2026-12-11 | maintainer | – | 2026-12-10 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P15-01 | Measure DungeonDraft roofs (test map) | approval | dropped: own roof layout (Q-110 changed) | maintainer | – | 2026-12-10 |
| P15-02 | Measure Foundry V14 roofs (test scene) | approval | done: confirmed by the acceptance (P15-13) with a real export | agent:claude | main | 2026-12-10 |
| P15-03 | ADR-0023 directional light; roofs ADR after P15-01/02 | P15-01, P15-02 | done: ADR-0023 (light), ADR-0024 (roofs; the export part follows P15-02) | agent:claude | main | 2026-12-10 |
| P15-04 | Geometry: roof faces, shadow sweep | P15-01 | done: longShadows, straight skeleton, roofGeometry (hip, gable) | agent:claude | main | 2026-12-10 |
| P15-05 | Core: roof, lighting.sun, object height, format | P15-03 | done: sun, height (format 17), roof element and commands (format 18) | agent:claude | main | 2026-12-10 |
| P15-06 | ddpack: roof styles, built-in styles | P15-01 | done: roof styles recognised, list_roof_styles; built-in red tiles, slate, thatch | agent:claude | main | 2026-12-10 |
| P15-07 | Render: roofs with slope shading | P15-04–06 | done (Q-119 approved) | agent:claude | main | 2026-12-10 |
| P15-08 | Render: sun light, long shadows, tile margin | P15-04, P15-05 | done (Q-116 approved) | agent:claude | main | 2026-12-10 |
| P15-09 | Desktop: roof tool, Sun section, object height | P15-07, P15-08 | done: Sun section, object height, roof tool (Q), roof panel, Roofs toggle | agent:claude | main | 2026-12-10 |
| P15-10 | Export: roofs in PNG/dd2vtt, .lcscene foreground and ceilings | P15-02, P15-07 | done: Foundry hides the roofs as in the demo (P15-13) | agent:claude | main | 2026-12-10 |
| P15-11 | Pack editor: Roofs kind | P15-06 | done (Q-117 approved) | agent:claude | main | 2026-12-10 |
| P15-12 | MCP tools and skill section | P15-05 | done: set_sun, height, add_roof, update_roof, move_roof, list_roof_styles, skill | agent:claude | main | 2026-12-10 |
| P15-13 | Acceptance: roofed, moonlit village (editor, Foundry) | all | done: accepted 2026-12-11 | maintainer | – | 2026-12-10 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P16-01 | ADR-0025 frame trace, recording format, session operations | approval | done | agent:claude | main | 2026-12-11 |
| P16-02 | Desktop: FrameTracer, session operations frameTrace and stroke | P16-01 | done | agent:claude | main | 2026-12-11 |
| P16-03 | MCP get_frame_trace, measure_stroke; measurement in docs/behavior | P16-02 | done: measured in docs/behavior/perf-brushes.md (live-check) | agent:claude | main | 2026-12-11 |
| P16-04 | Accessible names for every control; E2E name test | approval | done | agent:claude | main | 2026-12-11 |
| P16-05 | E2E helpers mapPoint, control; map-dragging tests moved | P16-04 | done | agent:claude | main | 2026-12-11 |
| P16-06 | Core: recording format; app: record, stop and save | P16-01 | done: core (format, recorder, replay), app (● Rec / ■ Stop in the top bar) | agent:claude | main | 2026-12-11 |
| P16-07 | Replay (session, MCP replay_recording); exact-replay test | P16-06 | done | agent:claude | main | 2026-12-11 |
| P16-08 | Acceptance: replayed recording, brush trace on a large map | all | done: accepted 2026-12-11 | maintainer | – | 2026-12-11 |

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P11-01 | Shortcut table, handler from it, overview dialog | Q-075 | done | agent:claude | main | 2026-12-10 |
| P11-02 | Settings dialog and settings file | – | done | agent:claude | main | 2026-12-10 |
| P11-03 | Autosave and recovery | Q-076 | done | agent:claude | main | 2026-12-10 |
| P11-04 | Crash reports (local) | Q-077 | done | agent:claude | main | 2026-12-10 |
| P11-05 | Plugin manager | Q-078 | done | agent:claude | main | 2026-12-10 |
| P11-06 | Small items: cut removes fills; git hook | Q-079 | done | agent:claude | main | 2026-12-10 |

Mode: solo, Linux-first (Q-010). See CONTRIBUTING.md.

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| UI-1 | Texture picker with previews | – | done (references Q-071) | agent:claude | main | 2026-12-10 |
| UI-2 | Layer bar with locks | – | done (references Q-071) | agent:claude | main | 2026-12-10 |
| UI-3 | Packs per map | – | done (references Q-072) | agent:claude | main | 2026-12-10 |
| UI-4 | Patterns as room floors | – | done (Q-072) | agent:claude | main | 2026-12-10 |
| UI-5 | Room tool with a pattern fill | – | done (Q-072) | agent:claude | main | 2026-12-10 |
| UI-6 | Every pack wall, like DungeonDraft | – | done | agent:claude | main | 2026-12-10 |
| UI-7 | Clean wall junctions, snapping, continuing walls | – | done (references Q-073) | agent:claude | main | 2026-12-10 |

Maintenance (outside a phase):

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| M-1 | Crash-safe file writes: one helper for every write in `apps/desktop/src-tauri` | – | todo | – | – | 2026-12-10 |

Notes on M-1: `write_map_file` (`lib.rs`, map saves) and `packs::write_atomic` (settings,
autosave recovery, plugin files, caches, `write_text_file`) write a temporary file and rename it,
but never call `fsync`: after a power cut the renamed file can be empty or cut short. The
temporary name is fixed (`<path>.tmp` or `<stem>.tmp`), so two writes to the same file at once
use the same temporary file. Fix: one helper that writes a uniquely named temporary file in the
same folder, syncs it, renames it, then syncs the folder (Unix); both write paths use it; the
bridge discovery file (`bridge.rs`) can use it too, keeping its 0600 mode. No new dependency
(the idea comes from storytold's `craft-atomic`, which is still at v0.1.0). Tests: concurrent
writes to one file never mix; a failed rename leaves the old file intact and no temporary file
behind.

## Completed phases

### Phase 8 – Lights and baked light (done 2026-12-10)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P8-01 | Measure DungeonDraft lights, ambient, baked look, dd2vtt lights | sample | done for phase 8; optional: dimmed ambient, block_light object, rotated light | maintainer | – | 2026-12-10 |
| P8-02 | ADR-0016 lights and baked light | P8-01 | done | agent:claude | main | 2026-12-09 |
| P8-03 | Core: light element, lighting, `blocksLight`; commands; format 11 | P8-02 | done | agent:claude | main | 2026-12-09 |
| P8-04 | Geometry: visibility polygons with property tests | P8-02 | done | agent:claude | main | 2026-12-09 |
| P8-05 | Render: light map, soft edges, multiply, preview, export variants | P8-03, P8-04 | done | agent:claude | main | 2026-12-09 |
| P8-06 | Desktop: light tool, panels, select tool support | P8-05 | done | agent:claude | main | 2026-12-09 |
| P8-07 | dd2vtt lights, Foundry export mode; MCP tools | P8-03 | done | agent:claude | main | 2026-12-09 |
| P8-08 | Import of DungeonDraft lights; comparison | P8-01, P8-05 | done | agent:claude | main | 2026-12-09 |
| P8-09 | Acceptance in Foundry V14 | all | done (accepted) | maintainer | – | 2026-12-10 |

### Phase 9 – Complete MCP and skills (done 2026-12-10)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P9-01 | ADR-0017 headless rendering; hidden render mode; `render_preview` regions | Q-062 | done | agent:claude | main | 2026-12-09 |
| P9-02 | Export and preview without the app through the render mode | P9-01 | done | agent:claude | main | 2026-12-09 |
| P9-03 | `generate_cave` | – | done | agent:claude | main | 2026-12-09 |
| P9-04 | `generate_rooms` | – | done | agent:claude | main | 2026-12-09 |
| P9-05 | Style presets and `apply_style` | Q-063 | done | agent:claude | main | 2026-12-09 |
| P9-06 | MCP review of all tools | – | done | agent:claude | main | 2026-12-09 |
| P9-07 | Skills and setup guide | P9-01..06 | done | agent:claude | main | 2026-12-09 |
| P9-08 | Acceptance run: crypt from a description | P9-07 | done (accepted in Lumencarta and Foundry) | agent:claude | main | 2026-12-10 |
| P9-09 | ADR-0018 pack format; reader; `lumencarta-pack build` | Q-064 | done | agent:claude | main | 2026-12-09 |
| P9-10 | 10,000-asset test pack | P9-09 | done | agent:claude | main | 2026-12-09 |
| P9-11 | ADR-0019 plugin API, sandbox, permissions | Q-065 | done | agent:claude | main | 2026-12-10 |
| P9-12 | Plugin host in app and MCP server | P9-11 | done | agent:claude | main | 2026-12-10 |
| P9-13 | Example plugins, template, skill | P9-12 | done | agent:claude | main | 2026-12-10 |

### Phase 7 – Objects and shadows (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P7-01 | Measure tint on RGB images and mirror | sample | dropped (maintainer, 2026-12-10): no import any more; tint and mirror are our own look, judged on screenshots | maintainer | – | 2026-12-10 |
| P7-02 | ADR-0015 objects and shadows | approval | done | agent:claude | main | 2026-12-09 |
| P7-03 | Core: asset mirror, tint, shadow; `asset.update`; shadow style; format v8 | P7-02 | done | agent:claude | main | 2026-12-09 |
| P7-04 | Core: `assets.scatter` with property tests | P7-02 | done | agent:claude | main | 2026-12-09 |
| P7-05 | Render: tint, object shadows, wall shadows | P7-03 | done | agent:claude | main | 2026-12-09 |
| P7-06 | Desktop: select tool for all elements, handles, properties panel | P7-03 | done | agent:claude | main | 2026-12-09 |
| P7-07 | Desktop: scatter tool; shadow panel | P7-04, P7-05 | done | agent:claude | main | 2026-12-09 |
| P7-08 | Performance: 5,000 objects with shadows | P7-05 | done | agent:claude | main | 2026-12-09 |
| P7-09 | MCP tools and tests | P7-03, P7-04 | done | agent:claude | main | 2026-12-09 |
| P7-10 | Import of objects; comparison | P7-01, P7-03 | done | agent:claude | main | 2026-12-09 |
| P7-11 | Screenshot tests; shadow look; acceptance | all | done | maintainer | main | 2026-12-09 |

### Phase 6 – Terrain brush and paths (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P6-01 | Measure terrain, paths and water in DungeonDraft | samples | done | agent:claude | main | 2026-12-09 |
| P6-02 | ADR-0014 terrain, paths and water model | P6-01 | done | agent:claude | main | 2026-12-09 |
| P6-03 | Built-in CC0 terrain and path textures | – | done | agent:claude | main | 2026-12-09 |
| P6-04 | Core: terrain element, splat tiles, brush, `terrain.*` commands, format v5 | P6-02 | done | agent:claude | main | 2026-12-09 |
| P6-05 | Render: splat shader, incremental tile upload | P6-04 | done | agent:claude | main | 2026-12-09 |
| P6-06 | Desktop: terrain tool, live preview, performance measurement | P6-05 | done | agent:claude | main | 2026-12-09 |
| P6-07 | Paths: model, command, rendering, tool | P6-02 | done | agent:claude | main | 2026-12-09 |
| P6-08 | Water: model, command, rendering with shoreline, tool | P6-02 | done | agent:claude | main | 2026-12-09 |
| P6-09 | MCP tools and tests | P6-04, P6-07, P6-08 | done | agent:claude | main | 2026-12-09 |
| P6-10 | Import terrain, paths, water; per-layer comparison | P6-04, P6-07, P6-08 | done | agent:claude | main | 2026-12-09 |
| P6-11 | Screenshot tests; acceptance | all | done | maintainer | main | 2026-12-09 |

### Phase 5 – Export v1: PNG and Universal VTT (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P5-01 | Measure DungeonDraft's dd2vtt | – | done | agent:claude | main | 2026-12-09 |
| P5-02 | ADR-0013 export architecture | approval | done | agent:claude | main | 2026-12-09 |
| P5-03 | dd2vtt writer with tests and a reference file | P5-02 | done | agent:claude | main | 2026-12-09 |
| P5-04 | `.dungeondraft_map` importer for walls and doors | P5-02 | done | agent:claude | main | 2026-12-09 |
| P5-05 | Comparison tool against DungeonDraft's dd2vtt | P5-03, P5-04 | done | agent:claude | main | 2026-12-09 |
| P5-06 | Tiled rendering, stitching in Rust, PNG/WebP/dd2vtt files | P5-03 | done | agent:claude | main | 2026-12-09 |
| P5-07 | Export and import dialogs | P5-06 | done | agent:claude | main | 2026-12-09 |
| P5-08 | MCP `export_png`, `export_dd2vtt` | P5-06 | done | agent:claude | main | 2026-12-09 |
| P5-09 | Acceptance in Foundry V14 | P5-07 | done | maintainer | main | 2026-12-09 |

### Phase 4 – Doors and windows (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P4-01 | Measure portals in DungeonDraft | – | done | agent:claude | main | 2026-12-09 |
| P4-02 | ADR-0012 portal model | approval | done | agent:claude | main | 2026-12-09 |
| P4-03 | Geometry: point at distance, nearest point, cutting polylines | P4-02 | done | agent:claude | main | 2026-12-09 |
| P4-04 | Model and commands: portals, move room/wall, re-anchoring, cascade delete; format v4 | P4-03 | done | agent:claude | main | 2026-12-09 |
| P4-05 | Built-in door, double door and window textures | – | done | agent:claude | main | 2026-12-09 |
| P4-06 | Rendering: wall gaps, portals on straight and curved walls, secret doors | P4-04, P4-05 | done | agent:claude | main | 2026-12-09 |
| P4-07 | Desktop: door/window tools, drag portal assets, move tool, portal menu | P4-06 | done | agent:claude | main | 2026-12-09 |
| P4-08 | MCP tools and tests | P4-04 | done | agent:claude | main | 2026-12-09 |
| P4-09 | Screenshot tests and comparison with the DungeonDraft test map | P4-06 | done | agent:claude | main | 2026-12-09 |
| P4-10 | Acceptance: door in a round wall; moving a room moves its doors | P4-07, P4-08, P4-09 | done | maintainer | main | 2026-12-09 |

### Phase 3 – Rooms and walls (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P3-01 | Measure walls, rooms and floors in DungeonDraft | – | done | agent:claude | main | 2026-12-09 |
| P3-02 | ADR-0011 room and wall model | approval | done | agent:claude | main | 2026-12-09 |
| P3-03 | Geometry: Clipper2 binding, shape builders, curve flattening, property tests | P3-02 | done | agent:claude | main | 2026-12-09 |
| P3-04 | Geometry: wall band (bevel/mitre corners, square ends, 1:1 `u`) | P3-03 | done | agent:claude | main | 2026-12-09 |
| P3-05 | Model and commands: room and wall elements, add/subtract room, draw wall; format v3 | P3-03 | done | agent:claude | main | 2026-12-09 |
| P3-06 | Default wall and floor textures (self-made), style references | P3-05 | done | agent:claude | main | 2026-12-09 |
| P3-07 | Rendering: walls and floors | P3-04, P3-06 | done | agent:claude | main | 2026-12-09 |
| P3-08 | Desktop: room, subtract and wall tools; style chooser | P3-07 | done | agent:claude | main | 2026-12-09 |
| P3-09 | MCP: `add_room`, `subtract_room`, `draw_wall`, `list_wall_styles` | P3-05 | done | agent:claude | main | 2026-12-09 |
| P3-10 | Screenshot tests and comparison with the DungeonDraft test map | P3-07 | done | agent:claude | main | 2026-12-09 |
| P3-11 | Acceptance: round room, angled corridor and L-room merged; Claude builds a room | P3-08, P3-09, P3-10 | done | maintainer | main | 2026-12-09 |

### Phase 2 – DungeonDraft packs and asset browser (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P2-01 | ADR-0010 pack access (byte ranges, no full extraction, caches, permission flag, settings) | – | done | agent:claude | main | 2026-12-09 |
| P2-02 | PCK reader over `ByteSource`, limits, `PackError`; Node `ByteSource` | P2-01 | done | agent:claude | main | 2026-12-09 |
| P2-03 | Mini pack builder, fixtures, fuzz tests for the reader | P2-02 | done | agent:claude | main | 2026-12-09 |
| P2-04 | Pack metadata, tolerant tags parser, kinds, definitions, permission flag, duplicates | P2-02 | done | agent:claude | main | 2026-12-09 |
| P2-05 | Catalog: entries, search and filters, index cache, measurement on FA | P2-04 | done | agent:claude | main | 2026-12-09 |
| P2-06 | `pnpm test:packs`: all local packs, acceptance packs, refused pack | P2-05 | done | agent:claude | main | 2026-12-09 |
| P2-07 | Asset element kind, file format v2, `asset.place`, `element.remove`/`restore` | – | done | agent:claude | main | 2026-12-09 |
| P2-08 | `AssetLayer` in render with `TextureProvider`, size rule, placeholder | P2-07 | done | agent:claude | main | 2026-12-09 |
| P2-09 | Desktop: settings, Rust range reader and cache, catalog loading, pack report | P2-05 | done | agent:claude | main | 2026-12-09 |
| P2-10 | Desktop: asset browser, active layer selector, drag and drop | P2-08, P2-09 | done | agent:claude | main | 2026-12-09 |
| P2-11 | MCP: `list_packs`, `search_assets`, catalog resource, `place_asset`, `delete_element` | P2-05, P2-07 | done | agent:claude | main | 2026-12-09 |
| P2-12 | Screenshot and e2e tests with the mini pack | P2-10 | done | agent:claude | main | 2026-12-09 |
| P2-13 | Acceptance: three real packs, drag and drop, Claude places via MCP live | P2-06, P2-11, P2-12 | done | maintainer | main | 2026-12-09 |

Mode: solo, Linux-first (Q-010). See CONTRIBUTING.md.

### Phase 1 – Core: data model, commands, camera (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P1-01 | ADR-0008 commands and model, ADR-0009 file format | – | done | agent:claude | main | 2026-12-09 |
| P1-02 | Model types, IDs, `checkInvariants` | P1-01 | done | agent:claude | main | 2026-12-09 |
| P1-03 | Command framework: definitions, validation, errors, dispatch | P1-02 | done | agent:claude | main | 2026-12-09 |
| P1-04 | `MapDocument` and history: undo/redo, transactions, limits, dirty | P1-03 | done | agent:claude | main | 2026-12-09 |
| P1-05 | Extension registry; built-ins register through it | P1-03 | done | agent:claude | main | 2026-12-09 |
| P1-06 | Built-in commands with execute and undo tests | P1-04, P1-05 | done | agent:claude | main | 2026-12-09 |
| P1-07 | Property tests: random command sequences, undo/redo round trips | P1-06 | done | agent:claude | main | 2026-12-09 |
| P1-08 | Save/load, migrations, clear file errors | P1-02 | done | agent:claude | main | 2026-12-09 |
| P1-09 | Camera and snapping math with property tests | P1-02 | done | agent:claude | main | 2026-12-09 |
| P1-10 | `MapView` in render: bounds, grid from the model, camera | P1-09 | done | agent:claude | main | 2026-12-09 |
| P1-11 | Desktop: document wiring, camera input, shortcuts, history bar, new/open/save | P1-04, P1-08, P1-10 | done | agent:claude | main | 2026-12-09 |
| P1-12 | MCP server, headless mode: generated tools, session tools, bundle, `.mcp.json` | P1-06, P1-08 | done | agent:claude | main | 2026-12-09 |
| P1-13 | Live mode: WebSocket bridge in the app, discovery file, token, MCP client | P1-11, P1-12 | done | agent:claude | main | 2026-12-09 |
| P1-14 | Screenshot tests: map bounds, grid on/off, zoomed camera, history bar | P1-11 | done | agent:claude | main | 2026-12-09 |
| P1-15 | Acceptance run: Claude Code creates, reads, undoes, redoes live; screenshots | P1-13, P1-14 | done | maintainer | main | 2026-12-09 |


### Phase 0 – Project scaffold (done 2026-12-09)

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P0-01 | Repository docs, plan, ADRs, contribution workflow | – | done | agent:claude | `p0-01-repo-docs` | 2026-12-09 |
| P0-02 | Toolchain pinning and root workspace | P0-01 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-03 | TypeScript, ESLint, Prettier base config | P0-02 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-04 | Package skeletons with smoke tests | P0-03 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-05 | Package boundaries with dependency-cruiser | P0-04 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-06 | Vitest workspace, coverage thresholds, fast-check, Stryker config | P0-04 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-07 | Grid rendering in `packages/render` | P0-04 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-08 | Tauri 2 + Svelte 5 desktop app showing the grid | P0-07 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-09 | Playwright screenshot test of the grid | P0-08 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-10 | Linux WebGL performance spike (5,000 sprites) | P0-08 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-11 | GitHub Actions: lint, test, build on 3 OS | P0-05, P0-06, P0-09 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-12 | `test:packs` entry point and pack-safety guards | P0-06 | done | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-13 | Name check: trademark, GitHub, domain | – | done | maintainer | – | 2026-12-09 |

Notes on phase 0: P0-02 to P0-12 were built together on one branch before solo mode existed.
Maintainer decisions are recorded in OPEN_QUESTIONS.md (Q-001 to Q-010).

## Phase history

| Phase | Started | Done | Notes |
| --- | --- | --- | --- |
| 0 – Project scaffold | 2026-12-09 | 2026-12-09 | Linux-first; Windows/macOS deferred (Q-010) |
| 1 – Core: data model, commands, camera | 2026-12-09 | 2026-12-09 | Live MCP bridge; accepted after live check |
| 2 – DungeonDraft packs and asset browser | 2026-12-09 | 2026-12-09 | 174,466 assets; refuses explicit permission false |
| 3 – Rooms and walls | 2026-12-09 | 2026-12-09 | Wall bands within 1.2 px of DungeonDraft |
| 4 – Doors and windows | 2026-12-09 | 2026-12-09 | Doors on curved walls (beyond DungeonDraft) |
| 5 – Export v1: PNG and Universal VTT | 2026-12-09 | – | – |
| 9 – Complete MCP and skills | 2026-12-09 | 2026-12-10 | Crypt accepted in Lumencarta and Foundry; plugins sandboxed |
| 8 – Lights and baked light | 2026-12-09 | 2026-12-10 | Accepted in Foundry V14 (tavern, crypt) |
