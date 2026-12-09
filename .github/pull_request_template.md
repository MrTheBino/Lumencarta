## Task

[P?-??] – link to the task in `docs/plan/phase-??-*.md`

## What changed

<!-- Short description. One topic per PR. -->

## How it was verified

<!-- Commands run, tests added, screenshots. Say what you could NOT verify. -->

## Checklist

- [ ] `pnpm lint && pnpm test` pass locally
- [ ] New or changed commands have execute and undo tests, an MCP tool, and a screenshot test if visible
- [ ] Bug fixes include a test that failed before the fix
- [ ] No test, tolerance or reference was weakened to get green
- [ ] No change to `**/__reference__/**` – or the maintainer approved it (link)
- [ ] Behaviour of DungeonDraft/Foundry was measured, not assumed (`docs/behavior/` link if relevant)
- [ ] Save format unchanged – or new version + migration + test
- [ ] No purchased pack content in the diff
- [ ] `docs/plan/STATUS.md` row updated to `review`
- [ ] ADR added if an architecture decision was made
