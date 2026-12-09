# Open questions

Questions that need a decision from the maintainer, or a measurement before anyone can
implement. Anyone may add a question. Only the maintainer resolves one; resolved questions move
to the bottom with the decision and date.

Format: `Q-<number>` · phase · question · options (with a recommendation) · raised by.

## Open

_None._

## Resolved

### Q-001 · Phase 0 · Screenshot references: one set or one per OS?

Rendering in headless Chromium with software WebGL should look identical on all systems, but
that is not measured yet.
Options: (a) one reference set, fixed tolerance – **recommended**, switch only if measured
differences require it; (b) one set per OS.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** one reference set with a fixed tolerance; switch to per-OS sets only if measured differences require it.

### Q-002 · Phase 0 · How to verify "the app starts on all three systems"?

CI can build on all three, but launching a GUI window in CI is only practical on Linux (Xvfb)
and Windows.
Options: (a) CI build on all three + automated launch smoke test on Linux/Windows + manual check
on macOS by the maintainer – **recommended**; (b) manual check on all three.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** CI builds on all three systems; automated launch smoke test on Linux and Windows; the maintainer checks macOS manually.

### Q-003 · Phase 0 · `exactOptionalPropertyTypes`

Stricter than required by CLAUDE.md; catches `undefined` vs. missing-property bugs in the save
format, but adds friction with some libraries.
Options: (a) enable – **recommended**; (b) leave off.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** `exactOptionalPropertyTypes` is enabled.

### Q-004 · Phase 0 · When does mutation testing (Stryker) run?

Options: (a) nightly scheduled CI job plus on demand – **recommended**; (b) on every PR (slow);
(c) only locally.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** Stryker runs as a nightly scheduled CI job and on demand, not on every PR.

### Q-006 · Phase 0 · Task tracking: repository only, or also GitHub Issues?

Currently tasks live in `docs/plan/STATUS.md` and are claimed by a commit to `main`. This works
for every agent with git only. GitHub Issues would add notifications and discussion, but every
agent then needs `gh` access.
Options: (a) repository only – **current**; (b) Issues mirror the tasks.
Raised by: agent, 2026-12-09.
**Decision (maintainer, 2026-12-09):** tasks are tracked in the repository only (STATUS.md, claimed by a commit to `main`). Branch protection on `main` must allow the maintainer's and agents' accounts to push claim commits. ADR-0005 accepted.

### Q-005 · Phase 0 · Code of conduct contact

The Code of Conduct needs a contact for reports.
**Decision (maintainer, 2026-12-09):** reports go to mrthebino@gmail.com.
