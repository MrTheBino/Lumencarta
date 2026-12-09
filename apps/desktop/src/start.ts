import { createGridLayer } from '@lumencarta/render';
import { Application } from 'pixi.js';
import { frameRendered, launchOptions, logRenderer } from './host';
import { startPerfScene } from './perf-scene';
import { describeRenderer } from './renderer-info';

const BACKGROUND = 0x1b1f27;

/** Starts the editor surface inside `host`. Returns a function that tears it down. */
export async function startEditor(host: HTMLElement): Promise<() => void> {
  const { scene, perfSprites } = await launchOptions();
  const app = new Application();

  if (scene === 'grid-fixture') {
    // Fixed, deterministic setup for the screenshot test: no resize, no device pixel ratio.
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
      const grid = createGridLayer({ widthCells: 30, heightCells: 20, cellSize: 50 });
      grid.position.set(20.5, 20.5);
      app.stage.addChild(grid);
    }
  }

  host.appendChild(app.canvas);
  await logRenderer(describeRenderer(app.renderer));
  app.render();
  requestAnimationFrame(() => {
    void frameRendered();
  });

  return () => {
    app.destroy(true, { children: true });
  };
}
