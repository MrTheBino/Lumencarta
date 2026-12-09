import { type Application, UPDATE_PRIORITY } from 'pixi.js';
import type { EditorController } from './editor/controller';
import type { EditorUiState } from './editor/ui-state.svelte';
import { reportPerf } from './host';
import { stats } from './perf-scene';

const WARMUP_FRAMES = 60;
const STROKE_FRAMES = 600;

/**
 * Phase 6 "Done when": a brush stroke across 4 textures on a 40 × 40 map at 60 fps. Paints with
 * the editor's own stroke path (live preview), one new point per frame, moving across the whole
 * map, then reports frame interval and work time per frame (like the phase 0 perf scene).
 */
export function startTerrainPerf(
  app: Application,
  controller: EditorController,
  ui: EditorUiState,
): void {
  controller.session.createMap({ name: 'Terrain perf', widthCells: 40, heightCells: 40 }, true);
  const layerId = controller.activeLayer()?.layerId ?? '';
  // Four textures in use: paint slots 2–4 once so the stroke crosses existing weights.
  for (const [slot, y] of [
    [2, 8],
    [3, 20],
    [4, 32],
  ] as const) {
    controller.session.dispatch({
      type: 'terrain.paint',
      params: {
        layerId,
        slot,
        points: [
          { x: 0, y },
          { x: 40, y },
        ],
        size: 6,
        softness: 0.6,
      },
    });
  }
  controller.fit();
  ui.terrainSlot = 2;
  ui.brushSize = 3;
  ui.brushFray = 0.4;

  const centre = { x: app.screen.width / 2, y: app.screen.height / 2 };
  const radius = Math.min(app.screen.width, app.screen.height) * 0.4;
  const at = (i: number) => ({
    x: centre.x + Math.cos(i / 25) * radius * Math.cos(i / 97),
    y: centre.y + Math.sin(i / 31) * radius,
  });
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
    if (frame === WARMUP_FRAMES) controller.beginStrokeAt(at(frame));
    else if (frame > WARMUP_FRAMES) {
      frameTimes.push(now - last);
      controller.extendStrokeAt(at(frame));
    }
    last = now;
    frame++;
    if (frame > WARMUP_FRAMES + STROKE_FRAMES) {
      done = true;
      const before = performance.now();
      controller.endStroke();
      const commit = performance.now() - before;
      const history = controller.session.document.history;
      void reportPerf(
        JSON.stringify({
          scene: 'terrain-perf',
          map: '40x40',
          textures: 4,
          viewport: `${String(app.screen.width)}x${String(app.screen.height)}`,
          frameInterval: stats(frameTimes),
          work: stats(workTimes),
          commitMs: Number(commit.toFixed(1)),
          undoSteps: history.undoSteps.length,
          lastStep: history.undoLabel,
        }),
      );
    }
  });
}
