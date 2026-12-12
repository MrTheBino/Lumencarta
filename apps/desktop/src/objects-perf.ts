import { type Application, UPDATE_PRIORITY } from 'pixi.js';
import type { EditorController } from './editor/controller';
import { logInfo, reportPerf } from './host';
import { stats } from './perf-scene';

const COUNT = 5000;
const WARMUP_FRAMES = 90;
const FRAMES = 600;

/**
 * Phase 7 "Done when": 5,000 objects on one map stay smooth. Scatters 5,000 objects with the
 * default drop shadows and wall shadows (a room) over a 60 × 40 map, then pans and zooms every
 * frame and reports frame interval and work time (like the other perf scenes).
 */
export function startObjectsPerf(app: Application, controller: EditorController, colors = 0): void {
  const session = controller.session;
  const t0 = performance.now();
  session.createMap({ name: 'Objects perf', widthCells: 60, heightCells: 40 }, true);
  const layerId = controller.activeLayer()?.layerId ?? '';
  session.dispatch({
    type: 'room.add',
    params: { layerId, shape: { type: 'rectangle', x: 2, y: 2, width: 56, height: 36 } },
  });
  const assets = [
    { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' },
    { pack: 'mini0001', path: 'textures/objects/table_2x1.png' },
    { pack: 'mini0001', path: 'textures/objects/Barrel.WEBP' },
  ];
  // Three scatter commands (at most 2,000 objects each), then fill up to exactly COUNT.
  for (const [i, rows] of [
    [0, [2, 14]],
    [1, [14, 26]],
    [2, [26, 38]],
  ] as const) {
    const scattered = session.dispatch({
      type: 'assets.scatter',
      params: {
        idPrefix: `perf-${String(i)}`,
        layerId,
        assets,
        shape: { type: 'rectangle', x: 2, y: rows[0], width: 56, height: rows[1] - rows[0] },
        density: 2.6,
        spacing: 0.25,
        seed: i + 1,
      },
    });
    if (!scattered.ok) void logInfo(`[objects-perf] scatter failed: ${scattered.error.message}`);
  }
  const placed = () =>
    session.document.state.floors[0]?.layers[0]?.elements.filter((e) => e.kind === 'asset')
      .length ?? 0;
  // Fill up to COUNT; stop on the first failure instead of looping forever.
  for (let n = 0; placed() < COUNT; n++) {
    const result = session.dispatch({
      type: 'asset.place',
      params: {
        layerId,
        ...assets[n % 3],
        x: (3 + (n % 54)) * 256 + 64,
        y: (3 + (Math.floor(n / 54) % 34)) * 256 + 64,
        rotation: (n * 37) % 360,
      },
    });
    if (!result.ok) {
      void logInfo(`[objects-perf] place failed: ${result.error.message}`);
      break;
    }
  }
  // Phase 17: every object tinted, in `colors` different colours (ADR-0027).
  if (colors > 0) {
    const ids = (session.document.state.floors[0]?.layers[0]?.elements ?? [])
      .filter((e) => e.kind === 'asset')
      .map((e) => e.id);
    const tint = (i: number) =>
      (0x404040 + ((((i % colors) * 0x9e3779b1) >>> 8) % 0xbfbfbf)).toString(16).padStart(6, '0');
    session.dispatch({
      type: 'asset.update',
      params: { assets: ids.map((id, i) => ({ id, tint: tint(i) })) },
    });
  }
  controller.fit();
  void logInfo(
    `[objects-perf] setup ${String(placed())} objects in ${(performance.now() - t0).toFixed(0)} ms`,
  );

  const frameTimes: number[] = [];
  const workTimes: number[] = [];
  let frame = 0;
  let last = performance.now();
  let frameStart = last;
  let done = false;
  app.ticker.add(
    () => {
      frameStart = performance.now();
    },
    undefined,
    UPDATE_PRIORITY.INTERACTION,
  );
  app.ticker.add(
    () => {
      if (frame > WARMUP_FRAMES && !done) workTimes.push(performance.now() - frameStart);
    },
    undefined,
    UPDATE_PRIORITY.UTILITY,
  );
  app.ticker.add(() => {
    if (done) return;
    const now = performance.now();
    if (frame > WARMUP_FRAMES) frameTimes.push(now - last);
    last = now;
    // Pan in a circle and zoom slowly in and out.
    const t = frame / 60;
    controller.moveCamera(Math.cos(t) * 6, Math.sin(t) * 4, 1 + Math.sin(t * 0.7) * 0.004);
    frame++;
    if (frame > WARMUP_FRAMES + FRAMES) {
      done = true;
      void reportPerf(
        JSON.stringify({
          scene: 'objects-perf',
          objects: placed(),
          colors,
          shadows: session.document.state.shadows.objects.enabled,
          viewport: `${String(app.screen.width)}x${String(app.screen.height)}`,
          frameInterval: stats(frameTimes),
          work: stats(workTimes),
        }),
      );
    }
  });
}
