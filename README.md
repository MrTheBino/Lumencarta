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

Set up in phase 0 (task P0-02); exact versions will be pinned in the repository.

- Node.js (version in `.nvmrc`) and pnpm via `corepack enable`
- Rust via rustup (for Tauri)
- Tauri 2 system dependencies for your OS: <https://v2.tauri.app/start/prerequisites/>

## Commands

```bash
pnpm install      # install dependencies
pnpm dev          # run the desktop app in dev mode
pnpm lint         # ESLint + dependency-cruiser + type check
pnpm test         # unit, property-based and screenshot tests
pnpm test:packs   # tests against your local packs (needs LUMENCARTA_PACKS_DIR)
pnpm build        # production build for the current OS
```

## Repository layout

| Path | Contents |
| --- | --- |
| `packages/core` | Map model, commands, undo/redo, save/load, extension registry |
| `packages/geometry` | Polygons, curves, walls, Clipper2, visibility polygons |
| `packages/ddpack` | Reader for `.dungeondraft_pack` files, asset catalog |
| `packages/export` | PNG and dd2vtt export |
| `packages/mcp` | MCP server |
| `packages/plugin-api` | Public plugin API |
| `packages/render` | PixiJS rendering and shaders |
| `apps/desktop` | Tauri app with Svelte UI |
| `plugins/` | Example plugins and template |
| `skills/` | Skills for Claude |
| `docs/` | Plan, ADRs, measured behaviour |

## License

[MIT](LICENSE)
