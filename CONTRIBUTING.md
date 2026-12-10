# Contributing to Lumencarta

Thank you for helping. This guide is for humans and for AI coding agents (Claude Code or others)
working from a fresh clone on any machine. Everything you need is in the repository; nothing
depends on a particular machine or chat history.

## Read first

1. [CLAUDE.md](CLAUDE.md) – rules for architecture, verification and code quality. Binding for
   everyone, not only for Claude.
2. [docs/plan/ROADMAP.md](docs/plan/ROADMAP.md) – the phase plan: scope, order, "Done when".
3. [docs/plan/STATUS.md](docs/plan/STATUS.md) – current phase, open tasks, who works on what.
4. The implementation plan of the current phase: `docs/plan/phase-<NN>-<slug>.md`.
5. [docs/plan/OPEN_QUESTIONS.md](docs/plan/OPEN_QUESTIONS.md) – things waiting for a decision.

## Roles

- **Maintainer:** approves phase plans, reviews and merges every PR, approves changes to
  reference images and reference files (`**/__reference__/**`), decides open questions.
- **Contributor / agent:** picks a task, implements it on a branch, opens a PR. Never merges its
  own PR.

## How work is organised

```
ROADMAP.md            phases 0–11, each with "Done when"           (changes need maintainer approval)
  └─ phase-NN-*.md    implementation plan of one phase, split into tasks P<N>-<xx>
       └─ STATUS.md   task board: state, owner, branch, PR
```

- Only one phase is active at a time (see STATUS.md). Do not start tasks of a later phase.
- A phase starts with an implementation plan (`phase-NN-*.md`) that the maintainer approves
  before any code for that phase is written.
- Each task has an ID (`P0-03`), dependencies, the packages it touches and acceptance criteria.
  A task is sized for one focused PR.

## Current mode: solo, Linux-first

The maintainer currently works alone with agents in their own sessions, and only Linux matters
for now (decision Q-010). Speed of the local loop comes first:

1. **Sync.** `git switch main && git pull --rebase`.
2. **Pick the next task** in STATUS.md (`todo`, dependencies `done`) and set it to
   `in-progress` in the same commit as the work; no separate claim commit.
3. **Implement** in small steps with tests. Use `pnpm test:watch` while working.
4. **Verify locally:** `pnpm check` (lint and all tests, about 15 s). Also `pnpm smoke` (build
   and launch the app, about 15 s) when the app shell or rendering changed.
5. **Show the result** to the maintainer in the session: what changed, what was verified,
   screenshots for visible changes, what could not be verified.
6. **Commit on `main`** after a green `pnpm check`, with the STATUS.md row set to `done` once the
   maintainer accepted the task. Push when the maintainer says so.
7. CI runs on Linux after the push as a safety net. Nobody waits for it; if it turns red, fixing
   it is the next task.

Unchanged in solo mode: every rule in CLAUDE.md, reference images only with the maintainer's
approval, ADRs for decisions, measured behaviour in `docs/behavior/`.

## Team mode (when more people join)

Switch to this workflow when a second person or an unattended agent works on the repository.

## Workflow for one task

1. **Sync.** `git switch main && git pull --rebase`.
2. **Pick a task** in STATUS.md whose state is `todo` and whose dependencies are `done`.
3. **Claim it.** Edit only that row: state `claimed`, owner (your handle or
   `agent:<machine-or-session>`), date. Commit with message `chore(status): claim P0-03` and push
   directly to `main`. This is the only kind of commit allowed straight to `main`.
   - If the push is rejected, someone else pushed first: `git pull --rebase`. If the row is now
     taken, drop your change and pick another task. Git's fast-forward check is the lock.
4. **Branch.** `git switch -c p0-03-short-description`.
5. **Implement** in small commits, each with tests. Follow CLAUDE.md. Run `pnpm check` before
   every commit.
6. **Open a PR** using the template. Title `[P0-03] Short description`. Fill the checklist
   honestly; say what you could not verify.
7. **Update STATUS.md in the PR:** state `review`, PR number. The maintainer sets `done` when
   merging.
8. **Abandoning a task:** set the row back to `todo`, clear the owner, and write what you learned
   in the task's notes in the phase plan.

A claim older than 7 days without a pushed branch may be reset to `todo` by anyone; mention it in
the commit message.

## When you are stuck or unsure

- Do not guess behaviour of DungeonDraft or Foundry. Measure it and write it down in
  `docs/behavior/` (see the template there), or add an entry to OPEN_QUESTIONS.md.
- If a test or reference seems wrong, stop and explain why in the PR or in OPEN_QUESTIONS.md.
  Never weaken a test to get green.
- In property tests, do not call `expect` inside loops over many items (pairs of objects, pixels):
  compute the worst case in plain code and assert it once, naming the culprit in the message. One
  `expect` per pair made a test take over a second per case (Q-104).
- Screenshot tests never write a missing reference by themselves (`updateSnapshots: 'none'` in
  `apps/desktop/playwright.config.ts`). For a new or changed picture, make the candidate on
  purpose with `npx playwright test <spec> --update-snapshots=missing` (or `=all`) in
  `apps/desktop`, move it out of `__reference__/` to the maintainer for approval, and put it back
  only after the approval.
- If a task turns out bigger than one PR, split it in the phase plan (new IDs `P0-03a`,
  `P0-03b`) in your PR and say so.

## Branches, commits, PRs

- Branch names: `p<phase>-<task>-<slug>`, e.g. `p1-04-undo-grouping`. Docs-only:
  `docs-<slug>`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/):
  `feat(core): add undo grouping`, `fix(geometry): …`, `test(ddpack): …`, `docs: …`,
  `chore: …`. Scope = package name.
- One topic per PR. Keep PRs small enough to review in one sitting.
- CI must be green. The maintainer merges; nobody merges their own PR.

## Decisions and knowledge

| What                                         | Where                                                             |
| -------------------------------------------- | ----------------------------------------------------------------- |
| Architecture decision                        | New ADR in `docs/adr/` (copy `0000-template.md`)                  |
| Measured behaviour of DungeonDraft / Foundry | `docs/behavior/` (copy `TEMPLATE.md`)                             |
| Question that needs the maintainer           | `docs/plan/OPEN_QUESTIONS.md`                                     |
| Correction from the maintainer               | A rule in CLAUDE.md, a lint rule or a test (propose it in the PR) |

## Asset packs – legal and practical rules

- Purchased DungeonDraft packs and anything extracted from them **never** go into the
  repository, test fixtures, issues, PRs or CI logs.
- Public tests use only the self-made mini pack in `packages/ddpack/test/fixtures/`.
- Tests against real packs run only locally: set `LUMENCARTA_PACKS_DIR` and run
  `pnpm test:packs`.

## Code of conduct

Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
