# Linux / WebKitGTK: WebGL performance with many sprites

- **Measured on:** 2026-12-09
- **Versions:** Tauri 2.13, webkit2gtk-4.1 2.54.4, PixiJS 8.23.0 (WebGL2), CachyOS (Arch),
  kernel 7.3.8, NVIDIA GeForce RTX 5080, driver 620.85.02, Wayland session
- **Measured by:** agent (Claude Code), on the maintainer's machine
- **Used by:** ADR-0007 (Tauri vs. Electron), roadmap risk "WebKitGTK WebGL performance" (phase 0)

## Question

Can Tauri's Linux webview (WebKitGTK) render a map-like scene with 5,000 sprites smoothly, or do
we need Electron's bundled Chromium?

## Setup

Release build of `apps/desktop`, perf scene (`apps/desktop/src/perf-scene.ts`), window
1280×800, renderer resolution 1. Half of the sprites move and rotate every frame, half are
static. 2 s warm-up, 10 s measurement. Reproduce:

```bash
pnpm --filter @lumencarta/desktop tauri build --no-bundle
LUMENCARTA_SCENE=perf LUMENCARTA_PERF_SPRITES=5000 LUMENCARTA_PERF_EXIT=1 \
  apps/desktop/src-tauri/target/release/lumencarta-desktop
```

Two numbers are reported:

- **Frame interval:** time between frames. Capped by vsync at 60 Hz, so it cannot show headroom.
- **Work time:** CPU time from the frame's first update callback to the end of PixiJS's render
  call. It shows how much of the 16.7 ms frame budget is used. GPU time is not included.

## Observations

| Sprites | Frame interval mean (ms) | Frame interval p99 (ms) | Work mean (ms) | Work p99 (ms) |
| ------: | -----------------------: | ----------------------: | -------------: | ------------: |
|   5,000 |                    16.66 |                      18 |           1.28 |             2 |
|  20,000 |                    16.67 |                      18 |           5.79 |             7 |
|  50,000 |                    16.67 |                      18 |          14.91 |            17 |

- 60 fps held in all three runs. The worst single frame interval was 34 ms (50,000 sprites).
- Work time grows roughly linearly with sprite count; at 50,000 sprites the frame budget is used
  up.
- WebKitGTK caps the frame rate at 60 Hz even on a display running at a higher rate.
- WebKitGTK reports a masked GPU (`vendor=Apple Inc. gpu=Apple GPU`) through
  `WEBGL_debug_renderer_info`. The real GPU cannot be read from inside the webview.
- `performance.now()` has 1 ms resolution in WebKitGTK, so per-frame numbers are quantised.

## Other findings from the same setup

- PixiJS v8 compiles shaders with `eval()` by default. The app's Content Security Policy forbids
  `eval`, and without a fix the app shows no grid and reports nothing. Fix: import
  `pixi.js/unsafe-eval` before PixiJS runs (`apps/desktop/src/main.ts`). This keeps the CSP
  strict. Frontend errors are now forwarded to the app's stderr, so such failures are visible.

## Conclusion for Lumencarta

On this high-end machine WebKitGTK has ample headroom: 5,000 sprites use about 8 % of the frame
budget. This alone does not justify switching to Electron. It does not prove the same for weak
hardware (integrated GPUs, older CPUs). That is the case the roadmap risk is about.

## Open points

- Measure the same scene on at least one low-end Linux machine (integrated Intel or AMD GPU),
  preferably also on X11 and on Mesa drivers.
- Compare against Chromium on the same machine (not done; headless Chromium uses software
  rendering and is not comparable).
- GPU time is not measured; a GPU timer query or a heavier fill-rate scene would show it.
