# Phase 11 – Polish: implementation plan

**Plan state:** approved (maintainer, 2026-12-10; Q-075 to Q-079: recommendations accepted) ·
**Done:** 2026-12-10, every item below checked; installers and automatic updates stay paused.
Phase 10 stays open for more UI items; they come first when they arrive.

## Goal

Lumencarta is pleasant and safe to work with every day: shortcuts, settings, no lost work,
plugins managed in the app.

## Scope (roadmap phase 11, as changed on 2026-12-10)

- In: keyboard shortcuts, settings, crash reports, autosave, plugin manager.
- Paused until the maintainer starts them: installers and automatic updates (and the "fresh
  install" check).
- Dropped: complete import of DungeonDraft maps (Q-074), measuring DungeonDraft's tint and mirror
  (P7-01).
- Optional, proposed for phase 12: an own Foundry module (Q-079).

## Done when

- [x] Every action of the tool bar, top bar and panels can be reached by a documented shortcut or
      menu entry, and an overview of all shortcuts is shown in the app.
- [x] Settings are changed in one Settings dialog and survive a restart.
- [x] After the app is killed during editing, the next start offers the unsaved work back, at most
      one autosave interval old; nothing overwrites the user's own file without saving.
- [x] A crash leaves a readable report on the disk, and the next start says where it is; nothing is
      sent anywhere.
- [x] A plugin is installed from a file, its permissions are confirmed on install, it can be
      switched off and on, updated to a newer version and removed – all in the app.

## Design

### A. Keyboard shortcuts

- One table of shortcuts (`apps/desktop/src/editor/shortcuts.ts`): action, keys, title, where it
  applies (always, a tool, a selection). The key handler in the controller and the tooltips read
  from it, so they cannot disagree (today the keys live in a long `if` chain and in titles).
- Existing keys stay (Ctrl+N/O/S/Shift+S, Ctrl+Z/Y, tool letters, Delete, X, [ ], Ctrl+D, G, S, F,
  Space, Enter, Escape). New: `?` or F1 opens the shortcuts overview; Ctrl+E export, Ctrl+, settings,
  Ctrl+L layer bar, Ctrl+P plugins, + and − zoom, 0 fit.
- Overview dialog (`ShortcutsDialog.svelte`) grouped by area, searchable.
- Not editable in this phase (Q-075).

### B. Settings

- One Settings dialog (`SettingsDialog.svelte`): pack folder (moves here from the Packs panel,
  which keeps a link), plugin folder (shown, set by `LUMENCARTA_PLUGINS_DIR` or default), autosave
  on/off and interval, defaults for new maps (size, cell size), show grid and snap at start.
- Stored in `<config>/lumencarta/settings.json`; the Rust `Settings` struct gets the new fields with
  defaults (old files keep working); the MCP server reads the ones it needs (pack folder) as today.
- Tests: Rust round trip with old and new files; e2e: change, restart (reload), still set.

### C. Autosave and recovery

- While the map has unsaved changes, every N minutes (default 2) the app writes the map to a
  recovery file `<cache>/lumencarta/recovery/<map id>.lumencarta` – never to the user's file (Q-076).
  Saving or closing without changes removes it.
- On start: a recovery file newer than the map's last save is offered ("Restore unsaved work of
  'Crypt' from 14:32?" Restore / Discard). Restored maps keep their file path, and are marked as
  unsaved.
- Tests: unit tests of the timing and the file choice; e2e in the browser build with a short
  interval and a reload.

### D. Crash reports (local only)

- Frontend errors (already sent to `log_frontend_error`) and Rust panics (panic hook) go to
  `<cache>/lumencarta/logs/lumencarta-<date>.log`, with the app version and the last 50 log lines.
  Kept for 14 days.
- A marker file notes a session that did not end normally; the next start shows: "Lumencarta was
  closed unexpectedly. The report is in … – Open folder". Together with C, the work is offered back.
- Nothing is sent over the network (Q-077).

### E. Plugin manager

- Install from a plugin file: a zip (`.lcplugin`) holding `plugin.json` and the script, or a built
  plugin folder. The app checks `plugin.json` (as `parseManifest`), shows name, version, author,
  description and **the permissions it asks for** (confirmed here instead of later; denied ones stay
  denied), then copies it into the plugin folder under its id.
- Switch off / on: `plugins.json` gets `disabled: [ids]`; disabled plugins are not loaded (app and
  MCP server).
- Update: installing a plugin whose id exists replaces it after showing "1.0.0 → 1.1.0" and any new
  permissions (which must be confirmed again).
- Remove: deletes its folder after a question; its decisions in `plugins.json` are removed too.
- Rust commands for the copy, delete and the zip reading (the zip reader of the pack format,
  ADR-0018, is reused: plugins are stored zips too); `pnpm build:plugins --pack` writes `.lcplugin`
  files.
- MCP: `list_plugins` shows enabled/disabled; installing stays in the app only (Q-078).
- Tests: Rust (install, update, remove, refusals: path traversal in zips, bad manifest); unit
  tests of the manager; e2e in the browser build.

### F. Small items left from phase 10 (Q-079)

- Cut tool and pattern fills: cutting a room also cuts the floor patterns of the same layer in the
  cut shape (one undo step), so a fill never stays where the room is gone.
- A git hook that refuses a commit when `pnpm check` fails (proposed in phase 9).

## Tasks

| ID     | Task                                                     | Depends on |
| ------ | -------------------------------------------------------- | ---------- |
| P11-01 | Shortcut table, handler from it, overview dialog         | Q-075      |
| P11-02 | Settings dialog and settings file                        | –          |
| P11-03 | Autosave and recovery                                    | Q-076      |
| P11-04 | Crash reports (local)                                    | Q-077      |
| P11-05 | Plugin manager: install, confirm, switch, update, remove | Q-078      |
| P11-06 | Small items: cut removes fills; git hook                 | Q-079      |

Order: P11-03 and P11-04 first (they protect work), then P11-02, P11-01, P11-05, P11-06.

## Out of scope

Installers and automatic updates (paused), editable shortcuts, sending crash reports, a plugin
store or download from the internet, the Foundry module (proposed for phase 12).

## Implementation notes

- **P11-03 (2026-12-10):** core: `History.markUnsaved`, `MapDocument.replace(map, { unsaved })`,
  `EditorSession.restoreUnsaved(map, path)` (checked like a loaded map; keeps the file path;
  unsaved until saved). Rust `recovery.rs`: `recovery_write`, `recovery_remove`, `recovery_list` in
  `<cache>/lumencarta/recovery/<map id>.json` (IDs checked, atomic writes). App
  `editor/recovery.ts`: recovery file format (`lumencarta-recovery` 1: name, path, time, the map
  file), `Autosaver` (writes only unsaved maps, once per change), stores for Tauri and the browser's
  local storage. The controller autosaves every 2 minutes (browser build: `?autosave=<seconds>`),
  removes the copy when the map is saved, left after a discard or the app is closed with
  "Discard", and on start offers every copy found, newest first ("Restore" / "Discard"). Tests:
  core session tests, Rust, `recovery.test.ts`, e2e `autosave.spec.ts` (a reload stands for the
  crash). The interval moves into Settings with P11-02.
- **P11-04 (2026-12-10):** Rust `crashlog.rs`: a daily log `<cache>/lumencarta/logs/lumencarta-
<date>.log` (info, renderer and frontend error lines), a panic hook that writes a report with the
  last 50 lines, a `session-running` marker (editor sessions only, not the hidden render mode) and
  pruning after 14 days. SIGTERM now ends the app normally (tokio signal), so a shutdown is no
  "crash". The next start after an unexpected end shows "Lumencarta was closed unexpectedly last
  time. A report is in …" and then offers the unsaved work (P11-03). Nothing is sent (Q-077).
  Verified with the built app and a separate cache folder: after `kill -9` the next start reports
  it, the one after not; after SIGTERM exit code 0 and no report. Rust tests for dates, lines,
  report, marker and pruning.
- **P11-02 (2026-12-10):** settings in `settings.json` under `app` (Rust keeps unknown fields of
  the file now, `get_app_settings` / `set_app_settings`), checked in `editor/settings.ts` (each field
  falls back to its default on its own). Settings dialog (top bar "Settings…"): pack folder, plugin
  folder (shown), autosave on/off and minutes (applies at once), size and cell size of new maps,
  grid and snap at start. Deviation: the pack folder stays choosable in the Packs panel too, so its
  approved reference image stays as it is. Tests: Rust, `settings.test.ts`, e2e `settings.spec.ts`
  (save, reload, applied; Cancel; autosave off). Screenshot `settings-dialog.png`, approved in Q-080.
- **P11-01 (2026-12-10):** `editor/shortcuts.ts` holds every shortcut (action, keys, title, area,
  only with a selection / while drawing); the controller's key handler looks the press up there and
  runs the action (`#shortcutActions`), tool tips of the tool bar and top bar read their keys from
  it. New: Ctrl+E export, Ctrl+, settings, Ctrl+L layer bar, Ctrl+B asset browser, Ctrl+P
  plugins, Ctrl+Shift+P packs, + / − zoom, 0 fit, ? / F1 the overview (top bar "?"), which is
  grouped and searchable. Tests: `shortcuts.test.ts` (no key press with two meanings in one
  situation, matching incl. ⌘), e2e `shortcuts.spec.ts` (every shortcut has an action, the
  overview lists all, keys switch tools, open panels, zoom, undo). Screenshot
  `shortcuts-dialog.png`, approved in Q-080.
- **P11-05 (2026-12-10):** Rust `plugins.rs`: `install_plugin` (checked ID and plain file names,
  written next to the old version and swapped, so an update never leaves a half plugin),
  `remove_plugin` (also forgets its decisions), `set_plugin_enabled` (`disabled` in plugins.json),
  `read_plugin_folder`, `read_file_bytes`; hidden folders are skipped when listing. App
  `editor/plugin-install.ts`: `.lcplugin` = a stored zip like the pack format, read with the ddpack
  zip reader (files at the top, text only); `previewInstall` checks plugin.json and the script,
  knows updates and new permissions; the question names the version(s) and what it asks for, and
  installing grants exactly those (Q-078). Plugins panel: Install… (file), Install folder…, a box
  to switch each plugin off and on, Remove. Switched-off plugins are not loaded in the app nor in
  the MCP server (`readDisabled`). `pnpm build:plugins --pack` writes `<id>-<version>.lcplugin`.
  Tests: Rust (install, update replaces the folder, refusals, folder reading, on/off, forget),
  `plugin-install.test.ts`, MCP `plugins.test.ts` (switched off), e2e `plugin-manager.spec.ts`
  (install with confirmed permissions, off/on, update with a new permission, remove; declining and
  broken plugins). The Plugins panel's reference changed (new buttons), approved in Q-080.
- **P11-06 (2026-12-10):** the cut tool cuts the shape out of the rooms and the floor patterns of
  the layer in one undo step ("Cut out of rooms"); nothing to cut in one part is fine (e2e in
  `packs-per-map.spec.ts`). `.githooks/pre-commit` runs `pnpm check` and refuses the commit when it
  fails; `pnpm install` sets `core.hooksPath` through the root `prepare` script. L corners stay as
  they are; the Foundry module moves to phase 12 (Q-079).
- Observed once (2026-12-10) in the pre-commit `pnpm check`: the property test of `assets.scatter`
  took 5.4 s against the 5 s test limit and was stopped; the next run passed. Not changed or
  loosened. Together with the `water.spec` screenshot seen once in phase 10, a second load-related
  failure: if either repeats, a question goes to the maintainer.

## Part 2: release builds (plan of 2026-12-11)

**Plan state:** **approved** (2026-12-11; Q-143 universal DMG, Q-144 `server.js` in the app,
Q-146 first release 0.16.0; Q-142 and Q-145 open). Started by the maintainer on 2026-12-11.

**Decided (maintainer, 2026-12-11):**

- macOS and Windows builds are **not signed**: nothing is bought for an open-source app (no Apple
  developer account, no code-signing certificate or service).
- **No automatic updates.** A new version is downloaded from the releases page by hand. The
  Tauri updater, its keys and an update check in the app are out of scope.

### Where it stands

- `tauri.conf.json` bundles for all systems already (`bundle.active`, icons for every system);
  CI builds only on Linux and with `--no-bundle`.
- Windows and macOS run in CI only when started by hand (`all_systems`); started on 2026-12-11
  to learn where they stand (results below when known).
- The version is in four places and they disagree: `tauri.conf.json`, `src-tauri/Cargo.toml` and
  `apps/desktop/package.json` say 0.0.0, the app shows `APP_VERSION` 0.14.0.
- The MCP server is a Node script run from the repository (`.mcp.json`:
  `node packages/mcp/dist/server.js`). A user of a release has no repository.
- Settings, cache and plugins live in `~/.config/lumencarta` and `~/.cache/lumencarta` on every
  system, and the MCP server uses the same folders; so app and server agree, also on Windows.

### Design

1. **One version** (R-01): the root `package.json` holds it. A script (`pnpm version:set
<x.y.z>`) writes it to `tauri.conf.json`, `Cargo.toml`, `apps/desktop/package.json` and the
   Foundry module's `module.json`; the app reads it at build time instead of the constant
   `APP_VERSION`. A test checks that all places agree.
2. **Windows and macOS build and pass** (R-02): fix what the all-systems CI run shows (paths,
   WebView differences, the Windows smoke test). The screenshot references are Linux-only
   (decision Q-001: one reference set); on Windows and macOS the e2e tests run without the
   screenshot comparison unless they match (to be decided when the run shows it, Q-142).
3. **Release workflow** (R-03): `.github/workflows/release.yml`, started by a tag `v<x.y.z>`:
   - builds on Linux, Windows and macOS with `tauri-apps/tauri-action`;
   - Linux: AppImage and .deb; Windows: NSIS installer (installs per user, no admin rights);
     macOS: DMG for Apple Silicon and Intel (Q-143);
   - macOS unsigned but ad-hoc signed (`signingIdentity: "-"`), which Apple Silicon needs to
     start an app at all (to be checked on a Mac);
   - attaches the Foundry module as a zip (`lumencarta-importer.zip`) with its `module.json`, so
     Foundry can install it from the release's manifest URL;
   - creates a **draft** release with notes from the commits since the last tag; the maintainer
     publishes it.
4. **MCP server for users of a release** (R-04, Q-144): recommended: built into one file as now
   (`server.js`, bundled dependencies) and shipped inside the app as a resource; the app's
   Settings show the line to add to Claude Desktop or Claude Code (`node <path>/server.js`).
   Needs Node on the user's machine. Alternative: a standalone executable (Node SEA) as a Tauri
   sidecar, no Node needed, but a larger download and a build per system.
5. **Install notes** (R-05): `docs/install.md` and the release notes: how to open the unsigned
   app (macOS: right click → Open, or System Settings → Privacy & Security → Open anyway;
   Windows: SmartScreen → More info → Run anyway), where the pack folder is set, how to connect
   Claude.
6. **Fresh install check** (R-06, the phase's "Done when"): on each system, install from the
   draft release, set the pack folder, build a map, export it. Linux by the maintainer; Windows
   and macOS need a machine or a VM (Q-145).

### Tasks

| ID   | Task                                                             | Depends on  |
| ---- | ---------------------------------------------------------------- | ----------- |
| R-01 | One version number, set by a script, checked by a test           | Q-146       |
| R-02 | Windows and macOS build and pass CI                              | CI run      |
| R-03 | Release workflow: tag → draft release with installers and module | R-01, R-02  |
| R-04 | MCP server shipped for users of a release                        | Q-144       |
| R-05 | Install notes (unsigned apps, pack folder, Claude)               | R-03        |
| R-06 | Fresh install on Linux, Windows and macOS                        | R-03, Q-145 |

### Questions

Q-142 to Q-146 in `OPEN_QUESTIONS.md`.

### Notes from the implementation (R-02)

- **All-systems CI run of 2026-12-11** (`ca2caff`): Linux green. Windows failed in the unit
  tests (9); the later steps (Rust tests, e2e, build, smoke) did not run. macOS was cancelled
  before it failed anything: a push to `main` cancels a running CI run of the same branch
  (`concurrency`), so an all-systems run needs a quiet `main` while it runs.
- **Windows bug in the pack editor:** `baseName` split only at `/`. A user's file
  `C:\Users\…\stone.png` became the asset `textures/walls/C__Users_…_stone.png`, so a pack made
  on Windows did not find its own walls and floors (6 of the 9 failures: ddpack drafts, the MCP
  pack tools, roof styles). It splits at `/` and `\` now; pack paths keep `/`. Regression test
  with Windows paths in `draft.test.ts` (fails on Linux too without the fix).
- **Second all-systems run** (`7dcb3fd`): Linux green. Windows: unit tests pass now; one Rust
  test failed (it took file names with `rsplit('/')`; it uses `Path::file_name` now), so e2e,
  build and smoke did not run yet. macOS: 123 of 146 e2e pass, every map canvas screenshot
  among them; 21 panel screenshots differ (Q-142); the scatter test pressed Ctrl+click, a right
  click on macOS (now `ControlOrMeta`; the app took ⌘ already, Enter with ⌘ now too); the
  texture picker test did not wait for its preview images (now polls).
- **Q-142 (a):** the 21 screenshots of panels and dialogs, and of the map with a panel over it
  (`roofs-outline`, `select-handles`), go through `expectPanelScreenshot` (`e2e/scenes.ts`):
  compared on Linux, elsewhere only checked to be visible. Map screenshots are compared on every
  system. A new screenshot of a panel or dialog uses `expectPanelScreenshot`.
- **Third all-systems run** (`a5ae051`): Linux and macOS green (macOS for the first time with
  build). Windows: unit and Rust tests green; e2e 34 min with 62 timeouts. Q-147 (a): no e2e on
  Windows in CI.
- **Fourth all-systems run** (`473d802`): green on Linux, macOS and Windows (Windows: unit,
  Rust, build, launch smoke). **R-02 done.**
- **R-01 (one version):** the root `package.json` holds it (0.16.0, Q-146).
  `pnpm version:set <x.y.z>` (`scripts/set-version.mjs`) writes it to `apps/desktop/package.json`,
  `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`, the Foundry module's `module.json` and
  `package.json`, and `LUMENCARTA_VERSION` in `packages/core/src/version.ts`. The app (About,
  recordings, Foundry scenes, packs) and the MCP server (its server version, packs) take
  `LUMENCARTA_VERSION`; the two `'0.14.0'` constants are gone. `packages/core/test/version.test.ts`
  checks that every place agrees. Internal packages (0.0.0, private), the plugin API (1.0.0, its
  own compatibility promise) and the example plugins keep their versions. The About dialog now
  says 0.16.0; its screenshot stays within the tolerance (one digit), the test checks the text.
- **R-03 (release workflow):** `.github/workflows/release.yml`.
  - A tag `v<x.y.z>`: the draft job checks that the tag matches `package.json` and creates a
    draft release with notes generated from the commits.
  - The app jobs build with `tauri-action` and attach the installers: AppImage and .deb on
    Ubuntu 22.04 (older glibc, so they run on older systems), NSIS on Windows (installs per user,
    `installMode: currentUser`), a universal DMG on macOS (`--target universal-apple-darwin`,
    ad-hoc signed: `signingIdentity: "-"`). `bundle.targets` lists these four.
  - The Foundry job attaches `lumencarta-importer.zip` and `module.json`. `module.json` has
    `url`, `manifest` (the latest release's `module.json`) and `download` (this version's zip);
    `version:set` writes the version into `download`, the version test checks it.
  - Started by hand, the workflow is a dry run: it builds and keeps the files as workflow
    artifacts for 7 days; nothing is published.
- **Dry run of the release workflow** (2026-12-11, `c62e986`): all jobs green. Built:
  `Lumencarta_0.16.0_amd64.AppImage` (86 MB, carries its WebKit), `Lumencarta_0.16.0_amd64.deb`
  (7.9 MB), `Lumencarta_0.16.0_x64-setup.exe` (6.5 MB), `Lumencarta_0.16.0_universal.dmg`
  (15 MB), `lumencarta-importer.zip` and `module.json` (version and download 0.16.0). The
  AppImage started on the maintainer's Linux in smoke mode: it loaded the packs, placed an asset
  and a door, and rendered its first frame. **R-03 done**; whether the DMG and the installer
  start on a Mac and on Windows is the fresh-install check (R-06, Q-145).
- **R-04 (the MCP server for release users, Q-144 a):**
  - The build makes `packages/mcp/dist/server.js` (`beforeBuildCommand`; `beforeDevCommand` and
    `pnpm test:rust` too, since Tauri checks at compile time that a resource exists) and ships
    it as the resource `mcp/server.js`.
  - At start the app copies it to `~/.config/lumencarta/mcp/server.js` when it differs (an
    AppImage is mounted at another place on every start, so the resource's own path would not
    last) and writes `app.json` there: the app's file (`$APPIMAGE` for an AppImage). The server
    finds the app through it for rendering without the running app (`findApp`: environment,
    repository build, `app.json`, PATH). Rust `mcp_install.rs`, tests for copying and a missing
    resource; MCP test for `app.json`.
  - Settings → "Claude (MCP)": the Claude Code command (`claude mcp add lumencarta -- node
"<path>"`) and the Claude Desktop entry, each with Copy; or why there is no server. Pure
    `claudeConfig` with tests (spaces, Windows backslashes). `code`, `kbd`, `pre` and `samp` use
    the shipped mono font everywhere (`index.html`).
  - Checked with `pnpm smoke`: the release build copied the server and wrote `app.json`; started
    from there over stdio, it answered as `lumencarta` 0.16.0 with 93 tools.
  - The Settings dialog's reference changes (Q-148): in the browser build the section says it
    is in the desktop app.
- **R-06 (fresh install, Q-145 b):** `packages/mcp/scripts/install-check.mjs`
  (`pnpm install-check <app>`) plays the first use with an empty user folder: start without
  settings; start with a pack folder (the tests' mini pack), which must load; then the MCP
  server the app installed builds a map with an asset of the pack and exports it as PNG (size
  and the asset's colour checked) and dd2vtt (size, walls, image) through the installed app.
  That is the phase's "Done when" without a person. The release workflow runs it after the
  builds, also in a dry run: the .deb and the AppImage on Ubuntu 24.04 (built on 22.04), the
  silent Windows installer, the app from the DMG (also: both architectures, the ad-hoc
  signature, and what Gatekeeper says). Passed locally with the release build.
  - **Run of 2026-12-12** (`092f9b0`, run 48940011080): .deb, Windows installer and DMG pass
    every step, so the app also starts and renders on a Mac without a person (Q-002 left macOS to
    a manual check). The Mac app has both architectures and a valid ad-hoc signature; Gatekeeper
    rejects it, as `docs/install.md` says.
  - The AppImage did not start: `libEGL.so.1` missing. AppImages leave the graphics libraries to
    the system, and the CI runner is a server. Ubuntu's desktop needs them itself
    (`libmutter-14-0` depends on `libegl1`, `libgl1` and `libgbm1`), so the job installs that
    package instead of single libraries.
  - **Second run** (`7687aa4`, run 48941690327): all four packages pass every step. **R-06
    done**; the manual check on Windows and macOS (Q-145 b) comes later.
- **Tag `v0.16.0`** (2026-12-12, `ab12208`, run 48947128563): everything built and passed the
  fresh-install check, but the draft had only the Foundry files. The workflow asked the list of
  releases for the new draft's ID right after creating it and got nothing; `tauri-action` then
  skips the uploads without an error. The four installers of that run, the ones the check had
  installed, were attached by hand (same SHA-256). The workflow now takes the ID from the answer
  to the creation, stops without one, and a last job fails when a file is missing. A dry run
  cannot test this; the next release does.
- **R-05 (install notes):** `docs/install.md` for people who download a release; linked from the
  README and the release notes. Checked against the vendors' pages on 2026-12-12: Apple
  describes only System Settings → Privacy & Security → Open Anyway, so the right click named
  in the design above is not in the notes; Windows' Smart App Control has no exception for one
  app. The Foundry module's README installs from the release's manifest address.
- **Fixed on the way:** the Claude Code line in Settings lacked `--scope user`; without it the
  server is registered only for the folder the command runs in.
- **Open:** Node.js 22 as the minimum for the MCP server is the build target, not tested; all
  runs used Node 26.
- **The Foundry module is its own project** (Q-149, 2026-12-12): `foundry/`, its build script, its
  job in the release workflow and its place in `version:set` and the version test are gone. The
  code moved unchanged (three comments aside) to `MrTheBino/lumencarta-importer`, version 0.1.0,
  with its own checks and releases. Its tests read a package written by `toFoundryScene` at
  0.16.0 instead of calling it, so this repository no longer tests that the module reads what
  Lumencarta writes: a change to the package follows `docs/scene-format.md`.
- **Tests that assumed `/`:** the discovery folder and plugin folder tests compared fixed `/`
  paths, while the code joins with the system's separator. They compare with `join()` now; what
  they check is unchanged.
