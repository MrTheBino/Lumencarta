# ADR-0003: Monorepo and package boundaries

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** 0

## Context

The core must run in Node without a window (tests, MCP, CLI). Rendering and UI need the DOM and
PixiJS. If these leak into the core, headless use breaks quietly.

## Decision

A pnpm monorepo with the packages listed in CLAUDE.md. Only `packages/render` and `apps/desktop`
may import PixiJS or the DOM. Plugins may only import `packages/plugin-api`. The boundaries are
enforced by dependency-cruiser in `pnpm lint` and by per-package `tsconfig` `lib` settings.

## Consequences

- Export rendering in `packages/export` goes through an interface that `render` implements.
- Boundary violations fail CI, not review.
