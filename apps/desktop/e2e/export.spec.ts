import { expect, test } from '@playwright/test';
import { buildPortalScene, openEditor, settled } from './scenes';

test('tiled export: small tiles give the one-pass image, upright, with dd2vtt walls', async ({
  page,
}) => {
  await openEditor(page);
  await buildPortalScene(page);
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as {
      last: { width: number; height: number; rgba: Uint8Array; dd2vtt: string | null } | null;
    };
    const run = async (maxTile: number, format: 'png' | 'dd2vtt') => {
      const ok = await c.exportMap({
        path: `map.${format}`,
        format,
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
        maxTile,
      });
      if (!ok || !sink.last) throw new Error('export failed');
      return sink.last;
    };
    const single = await run(4096, 'png');
    const tiled = await run(70, 'dd2vtt'); // 70 does not divide 960 × 640: edge tiles are smaller
    let differing = 0;
    let maxDiff = 0;
    for (let i = 0; i < single.rgba.length; i++) {
      const d = Math.abs((single.rgba[i] ?? 0) - (tiled.rgba[i] ?? 0));
      if (d > 0) differing++;
      maxDiff = Math.max(maxDiff, d);
    }
    const px = (x: number, y: number) => {
      const i = (y * single.width + x) * 4;
      return Array.from(single.rgba.slice(i, i + 3));
    };
    const dd2vtt = JSON.parse(tiled.dd2vtt ?? '{}') as {
      resolution: { pixels_per_grid: number };
      portals: unknown[];
    };
    return {
      size: [single.width, single.height] as const,
      differing,
      maxDiff,
      background: px(16, 16),
      // Cell (5, 3) is inside the hall (cells 2–10 × 2–7); cell (5, 15) is the mirrored spot.
      hall: px(5 * 32 + 16, 3 * 32 + 16),
      mirrored: px(5 * 32 + 16, 15 * 32 + 16),
      // The secret door on the hall's left wall (cell 2, 4): the editor marks it, the image must not.
      secretDoor: px(2 * 32, 4 * 32),
      ppg: dd2vtt.resolution.pixels_per_grid,
      portals: dd2vtt.portals.length,
    };
  });
  expect(result.size).toEqual([960, 640]);
  // Q-029 (maintainer, 2026-12-09): the same geometry drawn at another tile offset rounds
  // differently on the GPU by at most one step per channel. A misplaced, missing or flipped tile
  // differs by far more.
  expect(result.maxDiff).toBeLessThanOrEqual(1);
  expect(result.differing).toBeLessThan(result.size[0] * result.size[1] * 4 * 0.001);
  expect(result.background).toEqual([0x23, 0x28, 0x33]);
  expect(result.hall).not.toEqual([0x23, 0x28, 0x33]);
  expect(result.mirrored).toEqual([0x23, 0x28, 0x33]);
  const [r, g, b] = result.secretDoor;
  expect((b ?? 0) - (g ?? 0), `secret door pixel ${String(result.secretDoor)}`).toBeLessThan(40);
  expect(r).toBeGreaterThan(0x40); // the wall itself is drawn there
  expect(result.ppg).toBe(32);
  expect(result.portals).toBeGreaterThanOrEqual(4);
});
