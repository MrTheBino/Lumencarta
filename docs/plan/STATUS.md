# Status

Task board for the active phase. How to claim and update rows is described in
[CONTRIBUTING.md](../../CONTRIBUTING.md#workflow-for-one-task).

States: `todo` · `claimed` · `in-progress` · `review` · `done` · `blocked`

## Current phase

**Phase 0 – Project scaffold** · implementation plan:
[phase-00-scaffold.md](phase-00-scaffold.md) · plan state: **approved** (maintainer, 2026-12-09)

## Tasks – phase 0

| ID | Task | Depends on | State | Owner | Branch / PR | Updated |
| --- | --- | --- | --- | --- | --- | --- |
| P0-01 | Repository docs, plan, ADRs, contribution workflow | – | review | agent:claude | `p0-01-repo-docs` | 2026-12-09 |
| P0-02 | Toolchain pinning and root workspace | P0-01 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-03 | TypeScript, ESLint, Prettier base config | P0-02 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-04 | Package skeletons with smoke tests | P0-03 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-05 | Package boundaries with dependency-cruiser | P0-04 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-06 | Vitest workspace, coverage thresholds, fast-check, Stryker config | P0-04 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-07 | Grid rendering in `packages/render` | P0-04 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-08 | Tauri 2 + Svelte 5 desktop app showing the grid | P0-07 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-09 | Playwright screenshot test of the grid | P0-08 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-10 | Linux WebGL performance spike (5,000 sprites) | P0-08 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-11 | GitHub Actions: lint, test, build on 3 OS | P0-05, P0-06, P0-09 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-12 | `test:packs` entry point and pack-safety guards | P0-06 | review | agent:claude | `p0-scaffold` | 2026-12-09 |
| P0-13 | Name check: trademark, GitHub, domain | – | done | maintainer | – | 2026-12-09 |

## Notes

- P0-02 to P0-12 were implemented together on branch `p0-scaffold` (stacked on
  `p0-01-repo-docs`), one commit per area, because they could only be verified together on a
  fresh setup. Later phases use one branch per task as described in CONTRIBUTING.md.
- Maintainer decisions 2026-12-09: grid reference image approved, ADR-0007 accepted (stay on
  Tauri), name "Lumencarta" cleared (P0-13).
- Linux-first and solo mode since 2026-12-09 (Q-010): local `pnpm check` is the gate, CI on
  Linux is a non-blocking safety net, Windows and macOS are deferred.
- Open for the phase exit: maintainer accepts the phase 0 result (P0-01 to P0-12).

## Phase history

| Phase | Started | Done | Notes |
| --- | --- | --- | --- |
| 0 – Project scaffold | 2026-12-09 | – | – |
