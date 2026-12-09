# AGENTS.md

Instructions for AI coding agents working on Lumencarta.

The binding rules are in [CLAUDE.md](CLAUDE.md); they apply to every agent, not only Claude.
The workflow for picking, claiming and delivering tasks is in [CONTRIBUTING.md](CONTRIBUTING.md).

Session start checklist:

1. `git switch main && git pull --rebase`
2. Read CLAUDE.md, then `docs/plan/STATUS.md` to find the active phase and its plan state.
3. If the plan state is not `approved`, do not write code for that phase. Work on the plan or
   on open questions instead.
4. Follow the current mode in CONTRIBUTING.md (now: solo, Linux-first, `pnpm check` as the gate).
