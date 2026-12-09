import { createGridLayer } from '@lumencarta/render';
import { Application } from 'pixi.js';
import { startBridge } from './editor/bridge';
import { EditorController } from './editor/controller';
import { memoryFiles, tauriFiles } from './editor/files';
import { memoryPackHost, PackService, tauriPackHost, type PackHost } from './editor/packs';
import type { EditorUiState } from './editor/ui-state.svelte';
import { frameRendered, logInfo, logRenderer, type Scene } from './host';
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
  smoke = false,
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
    controller = new EditorController(
      app,
      ui,
      memoryFiles(),
      new PackService(await testPackHost()),
    );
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
      controller = new EditorController(
        app,
        ui,
        isTauri() ? tauriFiles : memoryFiles(),
        new PackService(isTauri() ? tauriPackHost : await testPackHost()),
      );
      const c = controller;
      app.renderer.on('resize', () => {
        c.resized();
      });
      stopBridge = await startBridge(c);
    }
  }

  host.appendChild(app.canvas);
  if (controller) await controller.loadPacks();
  if (controller && smoke) await selfTest(controller);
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

/** Self-made test packs for the browser build (no purchased content). Loaded on demand only. */
async function testPackHost(): Promise<PackHost> {
  const { miniPack } = await import('@lumencarta/ddpack/testing');
  return memoryPackHost([{ fileName: 'mini.dungeondraft_pack', bytes: miniPack() }]);
}

/**
 * Start-up self-test for `LUMENCARTA_SMOKE` (the app is not scriptable from outside): reports
 * the packs, makes one thumbnail and draws one placed asset, then the app exits.
 */
async function selfTest(controller: EditorController): Promise<void> {
  const statuses = controller.packs.statuses;
  const count = (s: string) => statuses.filter((x) => x.status === s).length;
  await logInfo(
    `[packs] ${String(statuses.length)} files: ${String(count('loaded'))} loaded, ${String(count('refused'))} refused, ${String(count('duplicate'))} duplicate, ${String(count('error'))} errors; ${String(controller.packs.catalog.size)} assets`,
  );
  const entry = controller.packs.catalog.searchAll({ kinds: ['objects'] })[0];
  if (!entry) {
    await logInfo('[selftest] no object assets (no pack folder set?)');
    return;
  }
  const started = performance.now();
  const thumb = await controller.packs.thumbnailUrl(entry);
  await logInfo(
    `[selftest] thumbnail ${thumb ? 'ok' : 'FAILED'} for ${entry.packId}/${entry.path} in ${(performance.now() - started).toFixed(0)} ms`,
  );
  const target = controller.activeLayer();
  if (target) {
    controller.dispatch({
      type: 'asset.place',
      params: { layerId: target.layerId, pack: entry.packId, path: entry.path, x: 640, y: 640 },
    });
    await controller.whenIdle();
    const texture = await controller.packs.loadBytes(entry.packId, entry.path);
    await logInfo(
      `[selftest] asset placed; image ${texture ? `${String(texture.length)} bytes` : 'MISSING'}`,
    );
  }
}
