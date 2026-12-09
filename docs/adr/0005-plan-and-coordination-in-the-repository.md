# ADR-0005: Plan and coordination live in the repository

- **Status:** Accepted (maintainer, 2026-12-09)
- **Date:** 2026-12-09
- **Phase:** 0

## Context

Several AI agents on different machines work on Lumencarta. They share nothing but the git
repository. The original phase plan was written in German in a document outside the repository.

## Decision

- The English roadmap `docs/plan/ROADMAP.md` is the source of truth for scope and order.
- Each phase gets an implementation plan `docs/plan/phase-NN-*.md`, approved by the maintainer
  before code is written.
- `docs/plan/STATUS.md` is the task board. A task is claimed by a small commit pushed directly to
  `main`; git's fast-forward check prevents two agents from claiming the same task.
- Open questions go to `docs/plan/OPEN_QUESTIONS.md`.

## Consequences

- Any agent with read access to the repository can continue the work.
- Claim commits are the only direct pushes to `main`; branch protection must allow them for the
  maintainer's and agents' accounts, or claims move to a different mechanism (see Q-006).

## Alternatives considered

- **GitHub Issues / Projects:** better notifications, but every agent needs `gh` access and the
  plan is split from the code. Can be added later as a mirror.
