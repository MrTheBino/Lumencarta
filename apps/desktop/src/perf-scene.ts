import { type Application, Graphics, Sprite, UPDATE_PRIORITY } from 'pixi.js';
import { reportPerf } from './host';

const WARMUP_MS = 2000;
const MEASURE_MS = 10000;

/**
 * Dev-only performance scene for the roadmap's phase 0 risk check (5,000 sprites on WebKitGTK).
 * Half of the sprites move and rotate every frame, the other half are static. After the
 * measurement window it reports statistics through the host (stdout in the Tauri app):
 * - frame interval: time between frames; capped by vsync, so it cannot show headroom;
 * - work time: CPU time from the start of the frame's update to the end of PixiJS's render
 *   call, which shows how much of the frame budget is used.
 */
export function startPerfScene(app: Application, spriteCount: number): void {
  const shape = new Graphics().roundRect(0, 0, 32, 32, 6).fill({ color: 0xd9a441 });
  const texture = app.renderer.generateTexture(shape);
  const width = app.screen.width;
  const height = app.screen.height;

  const moving: { sprite: Sprite; vx: number; vy: number }[] = [];
  for (let i = 0; i < spriteCount; i++) {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.position.set(Math.random() * width, Math.random() * height);
    sprite.rotation = Math.random() * Math.PI * 2;
    sprite.alpha = 0.6;
    app.stage.addChild(sprite);
    if (i % 2 === 0) {
      moving.push({ sprite, vx: Math.random() * 2 - 1, vy: Math.random() * 2 - 1 });
    }
  }

  const frameTimes: number[] = [];
  const workTimes: number[] = [];
  const start = performance.now();
  let last = start;
  let frameStart = start;
  let reported = false;

  app.ticker.add(
    () => {
      frameStart = performance.now();
    },
    undefined,
    UPDATE_PRIORITY.INTERACTION,
  );

  // Runs after Application's render callback (priority LOW).
  app.ticker.add(
    () => {
      if (performance.now() - start > WARMUP_MS) workTimes.push(performance.now() - frameStart);
    },
    undefined,
    UPDATE_PRIORITY.UTILITY,
  );

  app.ticker.add((ticker) => {
    for (const m of moving) {
      m.sprite.x = (m.sprite.x + m.vx * ticker.deltaTime + width) % width;
      m.sprite.y = (m.sprite.y + m.vy * ticker.deltaTime + height) % height;
      m.sprite.rotation += 0.01 * ticker.deltaTime;
    }
    const now = performance.now();
    if (now - start > WARMUP_MS) frameTimes.push(now - last);
    last = now;
    if (!reported && now - start > WARMUP_MS + MEASURE_MS) {
      reported = true;
      void reportPerf(
        JSON.stringify({
          sprites: spriteCount,
          viewport: `${width}x${height}`,
          frameInterval: stats(frameTimes),
          work: stats(workTimes),
        }),
      );
    }
  });
}

export interface Stats {
  frames: number;
  avgFps: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
}

export function stats(times: number[]): Stats {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const mean = sorted.reduce((sum, t) => sum + t, 0) / Math.max(1, sorted.length);
  const round = (n: number): number => Number(n.toFixed(2));
  return {
    frames: sorted.length,
    avgFps: round(1000 / mean),
    meanMs: round(mean),
    p50Ms: round(at(0.5)),
    p95Ms: round(at(0.95)),
    p99Ms: round(at(0.99)),
    worstMs: round(at(1)),
  };
}
