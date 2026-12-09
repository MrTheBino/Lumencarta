import { createGridLayer } from '@lumencarta/render';
import { Application } from 'pixi.js';
import { startBridge } from './editor/bridge';
import { EditorController } from './editor/controller';
import { memoryFiles, tauriFiles } from './editor/files';
import type { EditorUiState } from './editor/ui-state.svelte';
import { frameRendered, logRenderer, type Scene } from './host';
import { startPerfScene } from './perf-scene';
import { describeRenderer } from './renderer-info';
import { isTauri } from '@tauri-apps/api/core';

const BACKGROUND = 0x1b1f27;

/** Fixed canvas size for the deterministic editor screenshot fixture. */
export const EDITOR_FIXTURE_SIZE = { width: 960, height: 640 } as const;

export interface Started {
  readonly controller: EditorController | null;
  readonly stop: () => void;
}

/** Starts the scene inside `host`. */
export async function startScene(
  host: HTMLElement,
  scene: Scene,
  perfSprites: number,
  ui: EditorUiState,
): Promise<Started> {
  const app = new Application();
  let controller: EditorController | null = null;
  let stopBridge: () => void = () => undefined;

  if (scene === 'grid-fixture') {
    // Fixed, deterministic setup for the phase 0 screenshot test: no resize, no device pixel ratio.
    await app.init({
      preference: 'webgl',
      width: 720,
      height: 720,
      background: BACKGROUND,
      antialias: false,
      resolution: 1,
      autoDensity: false,
    });
    const grid = createGridLayer({ widthCells: 10, heightCells: 10, cellSize: 70 });
    grid.position.set(10.5, 10.5);
    app.stage.addChild(grid);
  } else if (scene === 'editor-fixture') {
    await app.init({
      preference: 'webgl',
      ...EDITOR_FIXTURE_SIZE,
      background: BACKGROUND,
      antialias: false,
      resolution: 1,
      autoDensity: false,
    });
    controller = new EditorController(app, ui, memoryFiles());
  } else {
    await app.init({
      preference: 'webgl',
      resizeTo: host,
      background: BACKGROUND,
      antialias: true,
    });
    if (scene === 'perf') {
      startPerfScene(app, perfSprites);
    } else {
      controller = new EditorController(app, ui, isTauri() ? tauriFiles : memoryFiles());
      const c = controller;
      app.renderer.on('resize', () => {
        c.resized();
      });
      stopBridge = await startBridge(c);
    }
  }

  host.appendChild(app.canvas);
  await logRenderer(describeRenderer(app.renderer));
  app.render();
  requestAnimationFrame(() => {
    void frameRendered();
  });

  return {
    controller,
    stop: () => {
      stopBridge();
      controller?.destroy();
      app.destroy(true, { children: true });
    },
  };
}
