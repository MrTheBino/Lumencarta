# CLAUDE.md – Lumencarta

Lumencarta is an open-source desktop editor for tabletop battle maps (Windows, Linux, macOS).
It uses DungeonDraft asset packs, bakes lighting into the map image, exports to Universal VTT
(.dd2vtt) for Foundry VTT, and can be driven completely by Claude through MCP.

The phase plan [docs/plan/ROADMAP.md](docs/plan/ROADMAP.md) is the source of truth for scope and
order. Work on one phase at a time. A phase is done only when every item under "Done when" is
checked.

## Where things are

| What                                           | Where                          |
| ---------------------------------------------- | ------------------------------ |
| Phase plan (scope, order, "Done when")         | `docs/plan/ROADMAP.md`         |
| Active phase, task board, who works on what    | `docs/plan/STATUS.md`          |
| Implementation plan of a phase                 | `docs/plan/phase-NN-<slug>.md` |
| Questions waiting for the maintainer           | `docs/plan/OPEN_QUESTIONS.md`  |
| Workflow: claim a task, branch, PR             | `CONTRIBUTING.md`              |
| Architecture decisions                         | `docs/adr/`                    |
| Measured behaviour of DungeonDraft and Foundry | `docs/behavior/`               |

## Tech stack

- App shell: Tauri 2
- Language: TypeScript, strict
- UI: Svelte 5
- Rendering: PixiJS v8 (WebGL2)
- Geometry: Clipper2 (JS port) for polygon boolean operations
- Tests: Vitest (logic, property-based tests with fast-check), Playwright (screenshots)
- MCP: official TypeScript SDK
- Package manager: pnpm workspaces (monorepo)
- License: MIT

## Repository layout

| Path                  | Contents                                                       | May import PixiJS / DOM                  |
| --------------------- | -------------------------------------------------------------- | ---------------------------------------- |
| `packages/core`       | Map model, commands, undo/redo, save/load, extension registry  | no                                       |
| `packages/geometry`   | Polygons, curves, walls, Clipper2 binding, visibility polygons | no                                       |
| `packages/ddpack`     | Reader for .dungeondraft_pack (Godot PCK), asset catalog       | no                                       |
| `packages/export`     | PNG export (tiled), dd2vtt export                              | no (rendering goes through an interface) |
| `packages/mcp`        | MCP server (tools, resources)                                  | no                                       |
| `packages/plugin-api` | Public, versioned plugin API, worker sandbox, permissions      | no                                       |
| `packages/render`     | PixiJS rendering, shaders for terrain, shadows, light          | yes                                      |
| `apps/desktop`        | Tauri app with Svelte UI                                       | yes                                      |
| `plugins/`            | Example plugins and plugin template                            | no                                       |
| `foundry/`            | Foundry VTT module that imports `.lcscene` (plain JavaScript)  | no (runs inside Foundry)                 |
| `skills/`             | SKILL.md files for Claude                                      | –                                        |
| `docs/adr/`           | Architecture decision records                                  | –                                        |
| `docs/behavior/`      | Measured behavior of DungeonDraft and Foundry                  | –                                        |

Package boundaries are enforced by dependency-cruiser. Never bypass them.

## Commands

```bash
pnpm install          # install dependencies
pnpm check            # lint + all tests: the gate before every commit (~15 s)
pnpm smoke            # build the app and check that it starts and renders (~15 s, Linux)
pnpm test:watch       # unit tests in watch mode while working
pnpm build:mcp        # build the MCP server used by .mcp.json (packages/mcp/dist/server.js)
pnpm live-check       # real app + MCP server over the live bridge (needs pnpm smoke first)
pnpm dev              # run the desktop app in dev mode
pnpm lint             # ESLint + dependency-cruiser + type check
pnpm test             # unit, property-based and screenshot tests
pnpm test:packs       # tests against the local pack collection (local only, needs LUMENCARTA_PACKS_DIR)
pnpm build            # production build for the current OS
```

Run `pnpm check` before every commit. Local verification is the gate; CI only runs on Linux after
a push, as a safety net (decision Q-010). Only Linux matters for now.

## Architecture rules

1. The map is a pure data model. Rendering only reads it.
2. Every change to the map is a command in `packages/core`. UI, undo/redo, CLI, MCP and plugins all use the same commands. Never mutate the model directly.
3. The core (model, commands, geometry, import, export) runs in Node without a window.
4. The save format is versioned JSON. Any change needs a new version number and a migration with a test.
5. Assets are referenced by pack ID and path, never copied into map files.
6. The model supports multiple levels (floors) from the start, even before the UI exists.
7. Tools, generators, importers and exporters register through the extension registry, built-ins included. Nothing is hard-wired.
8. The plugin API only changes in a backward-compatible way or with a new major version.

## Every new command needs

- a test for execute and a test for undo (state after undo equals state before, exactly)
- an MCP tool with a clear description and an example
- a screenshot test if it changes what the user sees. A visual element that covers less than about
  0.1 % of the image in the usual view (the screenshot tolerance) gets its own zoomed-in screenshot
  test, otherwise the reference images cannot notice it.

## Verification rules

Writing code is cheap; verification is the bottleneck. Follow these rules strictly.

- **DungeonDraft is the reference.** When behavior should match DungeonDraft, compare against exports made in DungeonDraft (PNG, dd2vtt) of the same map. Do not assume.
- **Compare per layer.** Wall geometry, portals, terrain mask, light map and final image are compared separately, so a difference points to one package.
- **Group differences.** Group mismatches by layer, kind of difference and asset, so one bug shows up as one group.
- **Every bug fix comes with a test that fails before the fix and passes after it.**
- **Never guess.** If you do not know how DungeonDraft or Foundry behaves, say so, measure it, and document it in `docs/behavior/` before implementing.
- **No shortcuts to green.** Never change a test, loosen a tolerance, special-case an input or update a reference image just to make a check pass. If a test seems wrong, stop and explain why.
- **Reference images and reference files** (`**/__reference__/**`) are only updated with explicit approval from the maintainer.
- When you are unsure whether a fix is the right fix, open the question instead of choosing silently.

## Code quality

- TypeScript `strict` and `noUncheckedIndexedAccess`. No `any`, no `@ts-ignore` without a comment explaining why.
- Prefer pure functions in `core`, `geometry`, `ddpack` and `export`.
- Property-based tests (fast-check) for geometry and commands: unions without gaps, no self-intersections, undo restores state exactly.
- The PCK reader is fuzzed: corrupt input must never crash, it must produce a clear error.
- Coverage of at least 90 % in `core`, `geometry`, `ddpack` and `export`. Mutation testing with Stryker for `core` and `geometry`.
- Errors shown to users are clear and actionable. No silent failures.
- Small, focused pull requests. One topic per PR.
- Architecture decisions go into a short ADR in `docs/adr/`.

## Asset packs

- Packs are read-only. Never modify, re-pack or redistribute them.
- Purchased packs and anything extracted from them never go into the repository, test fixtures or CI.
- Public tests use the self-made mini pack in `packages/ddpack/test/fixtures/`.
- Tests against real packs run only locally via `pnpm test:packs`.

## Plugins

- Plugins talk to Lumencarta only through `packages/plugin-api`, never through internals or the DOM.
- Plugins run in a Web Worker. File and network access require a granted permission.
- Every plugin command is exposed as an MCP tool automatically.

## Foundry and dd2vtt

- Target Foundry VTT V14.
- dd2vtt has no window type and no levels. Document any workaround in `docs/behavior/`.
- Baked light is exported to Foundry as weak vision light by default, to avoid double lighting.

## How to work

1. At the start of a phase, read this file and the phase plan, then write an implementation plan (files, data structures, commands, MCP tools, tests) in `docs/plan/phase-NN-<slug>.md` and wait for approval.
2. Implement in small steps, each with tests.
3. At the end, check every item under "Done when" and show the screenshots.
4. When the maintainer corrects you, propose a rule for this file, a lint rule or a test so the mistake cannot happen again.

## Working from a fresh clone

Several agents on different machines work on this repository. You have no memory of earlier
sessions; the repository is the only shared state.

1. `git switch main && git pull --rebase`, then read `docs/plan/STATUS.md`.
2. If the active phase's plan is not `approved`, write no code for it.
3. Follow the current mode in `CONTRIBUTING.md` (now: solo, Linux-first; commits go to `main`
   after a green `pnpm check` and the maintainer's OK).
4. Never push without the maintainer's OK. In team mode: never merge your own PR.
5. Write down what you learned where the next agent will find it: the phase plan, an ADR,
   `docs/behavior/` or `OPEN_QUESTIONS.md`. Not in chat only.
6. All repository content is in English.
