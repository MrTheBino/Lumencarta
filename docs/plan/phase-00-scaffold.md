# Phase 0 – Project scaffold: implementation plan

**Plan state:** done – accepted by the maintainer 2026-12-09
**Roadmap:** [ROADMAP.md – Phase 0](ROADMAP.md#phase-0--project-scaffold)

## Goal

An empty window starts on Windows, Linux and macOS and draws a grid. The toolchain (install,
lint, boundaries, tests, screenshots, CI) works, so every later phase can rely on it.

## Done when (from the roadmap)

- [x] The app starts on Linux and shows a grid. Windows and macOS are deferred (Q-010).
- [x] `pnpm test` passes, including the screenshot test.

Additional exit checks derived from the roadmap (risk table and quality tools):

- [x] The Linux WebGL performance spike (P0-10) is measured and documented, and the Tauri vs.
      Electron decision is recorded as an ADR.
- [x] `pnpm lint` fails on a deliberate boundary violation (e.g. `core` importing `pixi.js`).
- [x] CI runs lint, tests, a build and a launch check on Linux after each push (safety net,
      not blocking; Q-010). Windows and macOS can be started by hand.

## Principles for this phase

- No feature code. Packages contain only what is needed to prove the toolchain works.
- Every tool version is pinned in the repo, so a fresh clone on any machine behaves the same.
- Exact versions are chosen and verified at implementation time (latest stable that works
  together); they are recorded in the lockfile and in P0-02's PR, never assumed from memory.

## Target layout after phase 0

```
.
├── .github/workflows/ci.yml
├── .nvmrc                      # Node version
├── package.json                # root scripts, packageManager field (pnpm)
├── pnpm-workspace.yaml
├── tsconfig.base.json          # strict, noUncheckedIndexedAccess
├── eslint.config.js            # flat config
├── .prettierrc
├── .dependency-cruiser.cjs     # package boundaries
├── vitest.workspace.ts
├── stryker.config.json         # core, geometry (runs once there is code to mutate)
├── rust-toolchain.toml         # for Tauri
├── packages/
│   ├── core/        src/index.ts, test/smoke.test.ts, package.json, tsconfig.json
│   ├── geometry/    (same shape)
│   ├── ddpack/      (same shape) + test/fixtures/README.md
│   ├── export/      (same shape)
│   ├── mcp/         (same shape)
│   ├── plugin-api/  (same shape)
│   └── render/      src/grid.ts, test/…  (may import pixi.js)
├── apps/desktop/
│   ├── src/                    # Svelte 5 UI, mounts render's grid
│   ├── src-tauri/              # Tauri 2 Rust shell
│   └── e2e/                    # Playwright screenshot tests + __reference__/
├── plugins/README.md
└── skills/README.md
```

Package names: `@lumencarta/core`, `@lumencarta/geometry`, … (workspace protocol, not
published).

## Root scripts

| Script            | Does                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------- |
| `pnpm dev`        | Runs the desktop app in dev mode (`tauri dev`)                                          |
| `pnpm lint`       | ESLint + dependency-cruiser + `tsc --noEmit` across the workspace                       |
| `pnpm test`       | Vitest (all packages) + Playwright screenshot tests                                     |
| `pnpm test:packs` | Tests against real packs; skips with a clear message if `LUMENCARTA_PACKS_DIR` is unset |
| `pnpm build`      | Production build for the current OS                                                     |
| `pnpm format`     | Prettier write                                                                          |

## Tasks

### P0-01 – Repository docs, plan, ADRs, contribution workflow

- Packages: none (docs only)
- Content: CLAUDE.md, AGENTS.md, README, CONTRIBUTING, CODE_OF_CONDUCT, LICENSE, roadmap,
  status board, this plan, ADR and behaviour templates, PR and issue templates, `.gitignore`,
  `.gitattributes`, `.editorconfig`.
- Accept: a fresh clone tells a new agent what to do next without any other context.

### P0-02 – Toolchain pinning and root workspace

- Files: `package.json` (with `packageManager` and `engines`), `pnpm-workspace.yaml`, `.nvmrc`,
  `rust-toolchain.toml`, `.npmrc` if needed.
- Setup path documented in README: Node via nvm/fnm, pnpm via `corepack enable`, Rust via rustup,
  Tauri system dependencies per OS (link to Tauri's prerequisites page).
- Accept: `pnpm install` on a clean clone succeeds with a frozen lockfile.

### P0-03 – TypeScript, ESLint, Prettier base config

- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
  (Q-003), `verbatimModuleSyntax`, ES module output.
- ESLint flat config with typescript-eslint strict type-checked rules;
  `@typescript-eslint/no-explicit-any: error`; `ban-ts-comment` allowing `@ts-expect-error` only
  with a description.
- Prettier with defaults plus `printWidth: 100`.
- Accept: a file with `any` or a bare `@ts-ignore` fails `pnpm lint`.

### P0-04 – Package skeletons with smoke tests

- One package per row in the CLAUDE.md layout table, each exporting a `VERSION` constant and one
  smoke test.
- `plugins/` and `skills/` contain a README describing their purpose and that content arrives in
  phase 9.
- Accept: `pnpm typecheck` and `pnpm test` pass. (Packages export their TypeScript sources
  directly; a separate build step is added when a package needs one, e.g. `mcp` for Node.)

### P0-05 – Package boundaries with dependency-cruiser

Rules (from CLAUDE.md "Repository layout"):

| Package                                         | May not import                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| core, geometry, ddpack, export, mcp, plugin-api | `pixi.js`, `@lumencarta/render`, `apps/desktop`, DOM-only modules |
| any package                                     | `apps/desktop`                                                    |
| plugins                                         | anything except `@lumencarta/plugin-api`                          |

DOM usage in non-DOM packages is also blocked by their `tsconfig.json` (`lib` without `DOM`).

- Accept: each rule is proven by a deliberate-violation fixture: `test/boundaries.test.ts` (part
  of `pnpm test`) runs dependency-cruiser on `test/boundaries/fixtures/` with the real rules and
  expects exactly one violation per rule. The fixtures are excluded from `pnpm lint`.

### P0-06 – Vitest workspace, coverage, fast-check, Stryker

- `vitest.workspace.ts` covering all packages; coverage via v8.
- Coverage thresholds 90 % (lines, branches, functions, statements) for `core`, `geometry`,
  `ddpack`, `export`. Enforced from the start; skeletons are trivially covered.
- fast-check installed; the first property test covers the grid line computation in `render`
  (`core` has no logic yet in phase 0).
- Stryker config for `core` and `geometry`; script `pnpm test:mutation`, not part of
  `pnpm test` (slow). Runs nightly in CI and on demand (Q-004).
- Accept: lowering coverage below 90 % in `core` fails `pnpm test`. (Thresholds apply to the full
  run; `vitest --project <name>` alone does not enforce them.)

### P0-07 – Grid rendering in `packages/render`

- `createGridLayer(options)`: draws a square grid with PixiJS v8 for a given map size in cells
  and cell size in pixels. Pure input → display objects; no app or DOM wiring.
- Unit test for the grid line computation (pure function, Node).
- Accept: function is used by the desktop app and by the screenshot test page.

### P0-08 – Tauri 2 + Svelte 5 desktop app showing the grid

- Scaffold `apps/desktop` (Vite + Svelte 5 + Tauri 2), one full-window PixiJS canvas, grid from
  P0-07, WebGL2 renderer requested explicitly; renderer info logged at start.
- Accept: `pnpm dev` opens a window with a grid on the implementer's OS; Linux and Windows
  verified by an automated launch smoke test in CI (P0-11), macOS manually by the maintainer
  (Q-002).

### P0-09 – Playwright screenshot test of the grid

- Playwright drives the Vite-served frontend in headless Chromium (Tauri's webview cannot be
  driven by Playwright on all systems). A test page renders a fixed grid (e.g. 10×10 cells,
  70 px).
- Reference image in `apps/desktop/e2e/__reference__/`; fixed tolerance set in config and noted
  in the PR. Initial reference approved by the maintainer.
- Accept: changing grid colour makes the test fail.

### P0-10 – Linux WebGL performance spike

- A dev-only scene with 5,000 sprites (moving and static) inside the Tauri app; measures frame
  time on Linux (WebKitGTK), and for comparison in Chromium.
- Results in `docs/behavior/perf-linux-webkitgtk.md` (hardware, driver, distro, numbers).
- Decision as ADR: stay on Tauri or switch to Electron. **The maintainer decides.**
- Accept: numbers measured on at least one real Linux machine, documented, ADR written.

### P0-11 – GitHub Actions

- Workflow `ci.yml` on push and PR: matrix `ubuntu-latest`, `windows-latest`, `macos-latest`.
  Steps: install (frozen lockfile), lint, unit tests, screenshot tests, `tauri build` (no
  signing yet).
- Pnpm store and Cargo caches.
- Nightly scheduled job for Stryker (Q-004).
- Branch protection on `main` requiring CI for PRs, while still allowing claim commits to
  `STATUS.md` by the maintainer's and agents' accounts (ADR-0005). The maintainer sets it in the
  GitHub settings.
- Accept: a PR with a failing test cannot be merged.

### P0-12 – `test:packs` entry point and pack-safety guards

- `pnpm test:packs` runs a separate Vitest project that is excluded from `pnpm test` and CI;
  without `LUMENCARTA_PACKS_DIR` it exits with a clear message.
- `.gitignore` excludes `*.dungeondraft_pack`, extracted pack caches and `.env*`.
- A CI check fails if a `*.dungeondraft_pack` or files over a size limit are committed outside
  `packages/ddpack/test/fixtures/`.
- Accept: committing a dummy `x.dungeondraft_pack` fails CI.

### P0-13 – Name check (maintainer)

- Trademark search (TMview) for "Lumencarta", GitHub organisation/repo name, domain.
- Result recorded in OPEN_QUESTIONS.md (resolved section).

## Risks in this phase

| Risk                                  | Handling                                                                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| WebKitGTK WebGL too slow              | P0-10 measures early; Electron fallback keeps the same TS code                                                                          |
| Screenshot differences between OS/GPU | Headless Chromium with software rendering in CI; one reference set; per-OS references only if measurements show they are needed (Q-001) |
| Tauri build needs OS packages in CI   | Install Tauri's Linux prerequisites in the workflow; documented in README                                                               |

## Out of scope for phase 0

Data model, commands, MCP tools, pack reading. These start in phase 1 and 2.

## Implementation notes

Recorded during implementation (2026-12-09), so the next agent does not rediscover them.

- **TypeScript 6.0.3, not 7.** TypeScript 7 (native) exists, but typescript-eslint and
  svelte-check support only up to 6.x. Revisit when they support 7.
- **pnpm 12** asks for approval when a dependency wants to install agent skills. `pixi.js` is
  denied in `pnpm-workspace.yaml` (`permissions`); approve such requests only after review.
- **PixiJS and CSP:** PixiJS v8 uses `eval()` unless `pixi.js/unsafe-eval` is imported. Without
  it, the Tauri app (strict CSP) renders nothing. See `docs/behavior/perf-linux-webkitgtk.md`.
- **Screenshot tolerance:** per-pixel threshold `0.02`, at most 0.1 % differing pixels. The first
  value tried (`0.1`) did not detect a clearly visible grid colour change (`0x3a4250` →
  `0x5a4250`); `0.02` detects it and passes three runs in a row.
- **Launch diagnostics:** the Tauri shell reads `LUMENCARTA_SMOKE`, `LUMENCARTA_SCENE`,
  `LUMENCARTA_PERF_SPRITES`, `LUMENCARTA_PERF_EXIT` (documented in `src-tauri/src/lib.rs`).
  Frontend errors are printed to the app's stderr.
- **Prettier** does not format `docs/plan/STATUS.md`: column padding would turn every task claim
  into a whole-table diff and cause needless merge conflicts.
- **Bundle identifier** is `org.lumencarta.desktop` (name cleared, Q-008). It must not change
  after the first release.
