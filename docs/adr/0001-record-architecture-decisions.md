# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 0

## Context

Lumencarta is built largely by AI coding agents on different machines, reviewed by one
maintainer. Agents have no memory between sessions. Reasons behind decisions must therefore live
in the repository, or they will be re-litigated or silently reversed.

## Decision

Architecture decisions are recorded as short ADRs in `docs/adr/`, using
[0000-template.md](0000-template.md). CLAUDE.md requires it.

## Consequences

Agents read the ADR index before changing architecture. A reversal needs a new ADR, which makes
it visible in review.
