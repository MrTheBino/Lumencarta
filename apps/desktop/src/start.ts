import { createGridLayer } from '@lumencarta/render';
import { Application } from 'pixi.js';
import { startBridge, startRenderService } from './editor/bridge';
import { EditorController } from './editor/controller';
import { MemoryExportSink, tauriExportSink } from './editor/exporting';
import { memoryFiles, tauriFiles } from './editor/files';
import { memoryPackHost, PackService, tauriPackHost, type PackHost } from './editor/packs';
import { MemoryPictures, tauriPictures } from './editor/pictures';
import { memoryPluginHost, tauriPluginHost } from './editor/plugins';
import { localRecoveryStore, tauriRecoveryStore } from './editor/recovery';
import { localSettingsHost, tauriSettingsHost } from './editor/settings';
import type { EditorUiState } from './editor/ui-state.svelte';
import {
  closeWindow,
  frameRendered,
  logInfo,
  logRenderer,
  previousSession,
  type Scene,
} from './host';
import { startPerfScene } from './perf-scene';
import { startObjectsPerf } from './objects-perf';
import { startTerrainPerf } from './terrain-perf';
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
  perf: { readonly perfSprites: number; readonly perfColors: number },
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
      new MemoryExportSink(),
      new MemoryPictures(),
      new URLSearchParams(window.location.search).has('hidden'),
    );
  } else {
    await app.init({
      preference: 'webgl',
      resizeTo: host,
      background: BACKGROUND,
      antialias: true,
    });
    if (scene === 'perf') {
      startPerfScene(app, perf.perfSprites);
    } else if (scene === 'objects-perf') {
      controller = new EditorController(
        app,
        ui,
        memoryFiles(),
        new PackService(await testPackHost()),
        new MemoryExportSink(),
      );
      await controller.loadPacks();
      startObjectsPerf(app, controller, perf.perfColors);
    } else if (scene === 'terrain-perf') {
      controller = new EditorController(
        app,
        ui,
        memoryFiles(),
        new PackService(await testPackHost()),
        new MemoryExportSink(),
      );
      startTerrainPerf(app, controller, ui);
    } else {
      controller = new EditorController(
        app,
        ui,
        isTauri() ? tauriFiles : memoryFiles(),
        new PackService(isTauri() ? tauriPackHost : await testPackHost()),
        isTauri() ? tauriExportSink : new MemoryExportSink(),
        isTauri() ? tauriPictures : new MemoryPictures(),
        scene === 'render-service',
      );
      const c = controller;
      app.renderer.on('resize', () => {
        c.resized();
      });
      if (scene === 'render-service') {
        // Render requests are answered only once the packs are loaded (else objects are missing).
        stopBridge = await startRenderService(c, c.loadPacks());
      } else stopBridge = await startBridge(c);
    }
  }

  host.appendChild(app.canvas);
  if (controller && scene !== 'render-service') {
    await controller.loadPacks();
    // Not in the render mode: it never runs commands.
    await controller.loadPlugins(isTauri() ? tauriPluginHost : memoryPluginHost());
    // A crash last time (P11-04): say where the report is; the unsaved work is offered below.
    const previous = await previousSession();
    if (previous?.crashed)
      controller.notice(
        `Lumencarta was closed unexpectedly last time. A report is in ${previous.logDir}.`,
      );
    if (smoke)
      await logInfo(
        `[session] previous ${previous?.crashed ? 'ended unexpectedly' : 'ended normally'}`,
      );
    // Settings (P11-02) start the autosave (P11-03); the browser build takes `?autosave=<seconds>`.
    const store = isTauri() ? tauriRecoveryStore : localRecoveryStore();
    const forced = new URLSearchParams(window.location.search).get('autosave');
    await controller.loadSettings(
      isTauri() ? tauriSettingsHost : localSettingsHost(),
      store,
      forced === null ? null : Number(forced) * 1000,
    );
    if (!smoke) await controller.offerRecovery(store);
  }
  if (controller && smoke) await selfTest(controller);
  await logRenderer(describeRenderer(app.renderer));
  app.render();
  requestAnimationFrame(() => {
    void (async () => {
      await frameRendered();
      if (!smoke) return;
      // End the way File → Quit does (UI-29): a refused close keeps the app open and the check
      // fails. The self-test changed the map, and a changed map would ask first.
      controller?.session.createMap({}, true);
      await logInfo('[smoke] closing the window');
      await closeWindow();
    })();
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
  const { colorPack, largeLcpack, miniPack, patternLcpack, wallLcpack } =
    await import('@lumencarta/ddpack/testing');
  const query = new URLSearchParams(window.location.search);
  // `?largepack=<n>`: also a generated Lumencarta pack of n assets (phase 9 scale test).
  const large = Number(query.get('largepack') ?? 0);
  // `?patternpack`: also a small pack with floor patterns (phase 10).
  const patterns = query.has('patternpack');
  // `?wallpack`: also a small pack with a wall that has no wall definition (UI-6).
  const walls = query.has('wallpack');
  // `?colorpack`: also a small pack with colourable images (phase 17).
  const colors = query.has('colorpack');
  return memoryPackHost([
    { fileName: 'mini.dungeondraft_pack', bytes: miniPack() },
    ...(large > 0 ? [{ fileName: 'large.lcpack', bytes: largeLcpack(large) }] : []),
    ...(patterns ? [{ fileName: 'patterns.lcpack', bytes: patternLcpack() }] : []),
    ...(walls ? [{ fileName: 'walls.lcpack', bytes: wallLcpack() }] : []),
    ...(colors ? [{ fileName: 'colors.dungeondraft_pack', bytes: colorPack() }] : []),
  ]);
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
  // Phase 4: the same path as dropping a portal asset from the browser onto a wall.
  const portal = controller.packs.catalog.searchAll({ kinds: ['portals'] })[0];
  if (portal && target) {
    controller.dispatch({
      type: 'room.add',
      params: {
        layerId: target.layerId,
        shape: { type: 'rectangle', x: 4, y: 4, width: 6, height: 4 },
      },
    });
    const map = controller.session.document.state;
    const onWall = controller.toScreen({ x: 7 * map.cellSizePx, y: 4 * map.cellSizePx });
    const before = controller.session.document.history.undoSteps.length;
    const ok = await controller.placePortal(
      onWall,
      { pack: portal.packId, path: portal.path },
      'door',
    );
    const after = controller.session.document.history;
    await logInfo(
      `[selftest] portal drop ${ok ? 'ok' : 'FAILED'} for ${portal.packId}/${portal.path} at screen ${onWall.x.toFixed(0)},${onWall.y.toFixed(0)}: ` +
        `steps ${String(before)} → ${String(after.undoSteps.length)}, last "${after.undoLabel ?? ''}"`,
    );
  }
}
