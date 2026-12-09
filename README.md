# Lumencarta

An open-source desktop editor for tabletop battle maps on Windows, Linux and macOS.

- Uses **DungeonDraft asset packs** you own, read-only and in place
- Rooms of any shape, walls, doors and windows, terrain painting, objects and shadows
- **Bakes lighting** into the map image
- Exports PNG/WebP and **Universal VTT (`.dd2vtt`)** for Foundry VTT
- Can be driven completely by **Claude through MCP**
- Extensible through a sandboxed plugin system

> **Status:** early development – phase 0 (project scaffold). Nothing is usable yet.
> See the [roadmap](docs/plan/ROADMAP.md) and the [status board](docs/plan/STATUS.md).

Lumencarta is not affiliated with DungeonDraft or Foundry VTT. It ships no assets; you use
packs you have bought.

## For contributors and AI agents

Start here, in this order:

1. [CLAUDE.md](CLAUDE.md) – binding rules for architecture, verification and code quality
2. [CONTRIBUTING.md](CONTRIBUTING.md) – how to pick, claim and deliver a task
3. [docs/plan/ROADMAP.md](docs/plan/ROADMAP.md) – phases 0–11 and their "Done when" criteria
4. [docs/plan/STATUS.md](docs/plan/STATUS.md) – the active phase and its task board

## Prerequisites

Pinned versions: Node in `.nvmrc`, pnpm in `package.json` (`packageManager`), Rust in
`rust-toolchain.toml`.

- **Node.js** (major version from `.nvmrc`)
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
pnpm install      # install dependencies
pnpm check        # lint + all tests (run before every commit)
pnpm smoke        # build the app and check that it starts and renders
pnpm test:watch   # unit tests in watch mode
pnpm dev          # run the desktop app in dev mode
pnpm lint         # ESLint + dependency-cruiser + type check
pnpm test         # unit, property-based and screenshot tests
pnpm test:packs   # tests against your local packs (needs LUMENCARTA_PACKS_DIR)
pnpm build        # production build for the current OS
pnpm test:mutation  # mutation testing (Stryker) for core and geometry; slow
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

Without the app running, the server edits its own map (save it with `save_map`). With the app
running, Claude edits the map open in the app, and both share one undo history (live mode, see
[docs/mcp-live-protocol.md](docs/mcp-live-protocol.md)). Every tool result says `"mode": "live"` or
`"mode": "headless"`. `pnpm live-check` demonstrates live mode with the real app.

## Repository layout

| Path                  | Contents                                                      |
| --------------------- | ------------------------------------------------------------- |
| `packages/core`       | Map model, commands, undo/redo, save/load, extension registry |
| `packages/geometry`   | Polygons, curves, walls, Clipper2, visibility polygons        |
| `packages/ddpack`     | Reader for `.dungeondraft_pack` files, asset catalog          |
| `packages/export`     | PNG and dd2vtt export                                         |
| `packages/mcp`        | MCP server                                                    |
| `packages/plugin-api` | Public plugin API                                             |
| `packages/render`     | PixiJS rendering and shaders                                  |
| `apps/desktop`        | Tauri app with Svelte UI                                      |
| `plugins/`            | Example plugins and template                                  |
| `skills/`             | Skills for Claude                                             |
| `docs/`               | Plan, ADRs, measured behaviour                                |

## License

[MIT](LICENSE)
