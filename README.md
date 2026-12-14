# Lumencarta

[![Version](https://img.shields.io/github/v/release/MrTheBino/Lumencarta?label=version&color=d9a441)](https://github.com/MrTheBino/Lumencarta/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/MrTheBino/Lumencarta/total?color=d9a441)](https://github.com/MrTheBino/Lumencarta/releases)
[![CI](https://github.com/MrTheBino/Lumencarta/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MrTheBino/Lumencarta/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/github/license/MrTheBino/Lumencarta)](LICENSE)

An open-source desktop editor for tabletop battle maps on Windows, Linux and macOS.

- Rooms of any shape, walls, doors and windows, terrain painting, paths, water, objects and
  shadows
- Several **floors** per map with stairs and openings, **roofs**, and directional sun or moon light
- **Bakes lighting** into the map image; colour grading, vignette and mood painting
- **Text:** place names, room numbers and notes in six fonts; notes for the game master stay out of the
  players' map
- **Colours** for every texture: tint objects, walls, floors, doors, paths and terrain, lay a colour
  gradient over them, or change their hue, saturation, brightness and contrast
- **Tracing image:** lay a picture of a map under your own, fit it to the grid with a few clicks, and
  draw after it
- Fast editing: select and move anything together, align and spread, pick up the look of an element,
  select everything alike; scatter plants and rubble that keep off paths, water and buildings
- Exports PNG/WebP, **Universal VTT (`.dd2vtt`)**, and a Foundry scene with one level per floor
  (`.lcscene`, imported by the [Lumencarta Importer](https://github.com/MrTheBino/lumencarta-importer) module for Foundry V14)
- A **pack editor** to make and share your own asset packs (`.lcpack`); also reads the DungeonDraft
  packs you own, in place and without changing them
- Can be driven completely by **Claude through MCP**, live in the open editor or without it
- Extensible through a sandboxed plugin system

**Install:** [docs/install.md](docs/install.md) – Windows, macOS and Linux, pack folder, Claude,
Foundry module.

> **Status:** usable. Phases 0–9 and 11–20 are done; phase 10 (user interface) takes new items while the
> maintainer builds maps by hand. The current version is on the [releases page](https://github.com/MrTheBino/Lumencarta/releases/latest). Lumencarta is
> used by hand on Linux; on Windows and macOS only automatic checks run so far. See the
> [roadmap](docs/plan/ROADMAP.md) and the [status board](docs/plan/STATUS.md).

Lumencarta is not affiliated with DungeonDraft or Foundry VTT. Walls, floors, terrain, paths and roofs
are built in; objects come from your own images or from packs you have bought.

## For contributors and AI agents

Start here, in this order:

1. [CLAUDE.md](CLAUDE.md) – binding rules for architecture, verification and code quality
2. [CONTRIBUTING.md](CONTRIBUTING.md) – how to pick, claim and deliver a task
3. [docs/plan/ROADMAP.md](docs/plan/ROADMAP.md) – the phases and their "Done when" criteria
4. [docs/plan/STATUS.md](docs/plan/STATUS.md) – the active phase and its task board

## Prerequisites

Pinned versions: Node in `.nvmrc`, pnpm in `package.json` (`packageManager`), Rust in
`rust-toolchain.toml`.

- **Node.js** 26 or later (major version from `.nvmrc`)
- **pnpm** 12 or later. A newer pnpm switches to the pinned version by itself. Note: Node 25+ no
  longer ships corepack; install pnpm through your package manager or `npm install -g pnpm`.
- **Rust** via rustup; the toolchain from `rust-toolchain.toml` is installed on first use.
- **Tauri 2 system dependencies** for your OS: <https://v2.tauri.app/start/prerequisites/>

Arch Linux / CachyOS:

```bash
sudo pacman -S --needed nodejs npm pnpm rustup webkit2gtk-4.1 base-devel curl wget file \
  openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
rustup default stable
```

Debian / Ubuntu (as in CI):

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

After cloning:

```bash
pnpm install
pnpm --filter @lumencarta/desktop exec playwright install chromium   # for screenshot tests
pnpm lint && pnpm test
```

## Commands

```bash
pnpm install          # install dependencies
pnpm check            # lint + all tests (run before every commit)
pnpm smoke            # build the app and check that it starts and renders
pnpm check:full       # check + smoke
pnpm test:watch       # unit tests in watch mode
pnpm dev              # run the desktop app in dev mode
pnpm lint             # ESLint + dependency-cruiser + type check
pnpm licenses:update  # list the licences of the shipped libraries again (after changing dependencies)
pnpm test             # unit, Rust, property-based and screenshot tests
pnpm test:packs       # tests against your local packs (needs LUMENCARTA_PACKS_DIR)
pnpm test:mutation    # mutation testing (Stryker) for core and geometry; slow
pnpm build            # production build for the current OS
pnpm build:mcp        # build the MCP server (packages/mcp/dist/server.js)
pnpm install-check <app>   # first use of an installed app: start, load a pack, build and export a map
pnpm live-check       # real app + MCP server over the live bridge (needs pnpm smoke first)
pnpm build:plugins    # bundle the example plugins; --install copies them to the plugin folder
pnpm lumencarta-pack build <folder> [out.lcpack]   # build an asset pack from a folder
```

Diagnostics for the desktop app (environment variables):

```bash
LUMENCARTA_SMOKE=1 <app>                      # exits with code 0 after the first frame
LUMENCARTA_SCENE=perf LUMENCARTA_PERF_SPRITES=5000 LUMENCARTA_PERF_EXIT=1 <app>   # perf report
```

## Using Lumencarta with Claude (MCP)

Lumencarta includes an MCP server, so Claude can create and edit maps.

```bash
pnpm build:mcp        # builds packages/mcp/dist/server.js
```

- **Claude Code in this repository:** the project file `.mcp.json` registers the server as
  `lumencarta`. Start Claude Code in the repository root and approve the server when asked.
- **Other clients** (Claude Desktop, Claude Code elsewhere): register the command
  `node <path-to-repo>/packages/mcp/dist/server.js` as a stdio MCP server.

Step-by-step setup for Claude Code and Claude Desktop, pack folder and skills:
[docs/setup-claude.md](docs/setup-claude.md). The skills are in [skills/](skills/).

Without the app running, the server edits its own map (save it with `save_map`). With the app
running, Claude edits the map open in the app, and both share one undo history (live mode, see
[docs/mcp-live-protocol.md](docs/mcp-live-protocol.md)). Every tool result says `"mode": "live"` or
`"mode": "headless"`. Previews and exports in headless mode start the app hidden in the
background. `pnpm live-check` demonstrates live mode with the real app.

## Foundry VTT

Two export paths: `.dd2vtt` works with any Universal VTT importer; the `.lcscene` package keeps
floors as Foundry V14 levels and needs the module
[Lumencarta Importer](https://github.com/MrTheBino/lumencarta-importer), a project of its own. The
file between the two is described in [docs/scene-format.md](docs/scene-format.md).

## Repository layout

| Path                  | Contents                                                      |
| --------------------- | ------------------------------------------------------------- |
| `packages/core`       | Map model, commands, undo/redo, save/load, extension registry |
| `packages/geometry`   | Polygons, curves, walls, Clipper2, visibility polygons        |
| `packages/ddpack`     | Asset packs (`.lcpack`, DungeonDraft), asset catalog          |
| `packages/export`     | PNG/WebP, dd2vtt and `.lcscene` export                        |
| `packages/mcp`        | MCP server                                                    |
| `packages/plugin-api` | Public plugin API                                             |
| `packages/render`     | PixiJS rendering and shaders                                  |
| `apps/desktop`        | Tauri app with Svelte UI                                      |
| `plugins/`            | Example plugins and template                                  |
| `skills/`             | Skills for Claude                                             |
| `site/`               | Website: landing page and user guide (GitHub Pages)           |
| `scripts/`            | Build, smoke and repository check scripts                     |
| `docs/`               | Plan, ADRs, measured behaviour, MCP and pack format docs      |

## License

[MIT](LICENSE)
