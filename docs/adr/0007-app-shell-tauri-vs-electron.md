# ADR-0007: Stay on Tauri after the Linux performance spike

- **Status:** Proposed – the maintainer decides
- **Date:** 2026-12-09
- **Phase:** 0

## Context

The roadmap names WebKitGTK's WebGL performance on Linux as the biggest risk and asks for an
early test with 5,000 sprites, with Electron as the fallback. The measurement is in
[docs/behavior/perf-linux-webkitgtk.md](../behavior/perf-linux-webkitgtk.md).

## Decision (proposed)

Stay on Tauri 2. On the first measured machine (RTX 5080, Wayland), 5,000 sprites use about
1.3 ms of the 16.7 ms frame budget, and 60 fps hold up to about 50,000 sprites.

Before this ADR is accepted, the same scene should be measured on one low-end Linux machine with
an integrated GPU. If that machine cannot hold 60 fps with 5,000 sprites, reopen the decision.

## Consequences

- Smaller downloads and memory use than Electron; Linux users depend on their system's
  WebKitGTK version.
- WebKitGTK caps at 60 Hz and hides the GPU name; diagnostics must not rely on the GPU string.
- Switching later remains possible: the TypeScript code does not depend on Tauri except for the
  small host bridge in `apps/desktop/src/host.ts`.

## Alternatives considered

- **Electron now:** predictable Chromium WebGL on all systems, but no measured need for it yet.
