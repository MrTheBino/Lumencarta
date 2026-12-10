import { expect, test, type Page } from '@playwright/test';
import { buildPortalScene, dispatch, openEditor, settled } from './scenes';

// Phase 13 (ADR-0021): the "gloom" look and the glow of lights.

/** A map-level command (no layer). */
async function mapCommand(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

/**
 * The portal scene at night on rocky ground: candles in the hall, a stronger glowing fire, a cold
 * light in the shed (the scene the maintainer chose the gloom values on, 2026-12-10).
 */
async function nightScene(page: Page): Promise<void> {
  await dispatch(page, 'terrain.fill', {
    slot: 4,
    shape: { type: 'rectangle', x: 0, y: 0, width: 30, height: 20 },
  });
  await buildPortalScene(page);
  await mapCommand(page, 'map.setLighting', { ambient: '4d4d5a' });
  await dispatch(page, 'light.add', { x: 1200, y: 1100, range: 4, color: 'ffb060' });
  await dispatch(page, 'light.add', { x: 2300, y: 900, range: 3, color: 'ff9040', glow: 2 });
  await dispatch(page, 'light.add', { x: 6400, y: 3500, range: 3, color: '80beff' });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
}

test('the gloom look: cool dark surroundings, warm lights with a glow, darker edges', async ({
  page,
}) => {
  await openEditor(page);
  await nightScene(page);
  await mapCommand(page, 'map.setLook', { preset: 'gloom' });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('mood-gloom.png');
});

test('zoomed: the glow of a light, stopped by the walls', async ({ page }) => {
  await openEditor(page);
  await nightScene(page);
  await mapCommand(page, 'map.setLook', { preset: 'gloom' });
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    c.fit();
    const p = c.toScreen({ x: 2300, y: 900 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 3);
  });
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await expect(page).toHaveScreenshot('mood-glow.png', {
    clip: {
      x: box.x + box.width / 2 - 200,
      y: box.y + box.height / 2 - 200,
      width: 400,
      height: 400,
    },
  });
});

test('tiled export with grading and glow gives the one-pass image', async ({ page }) => {
  await openEditor(page);
  await nightScene(page);
  await mapCommand(page, 'map.setLook', { preset: 'gloom' });
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { rgba: Uint8Array } | null };
    const run = async (maxTile: number) => {
      const ok = await c.exportMap({
        path: 'map.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
        maxTile,
      });
      if (!ok || !sink.last) throw new Error('export failed');
      return sink.last.rgba;
    };
    const single = await run(4096);
    const tiled = await run(70);
    let differing = 0;
    let maxDiff = 0;
    for (let i = 0; i < single.length; i++) {
      const d = Math.abs((single[i] ?? 0) - (tiled[i] ?? 0));
      if (d > 0) differing++;
      maxDiff = Math.max(maxDiff, d);
    }
    return { differing, maxDiff, total: single.length };
  });
  // Q-029: the plain image rounds differently at another tile offset by one step; the look's
  // contrast can make that two (Q-095, maintainer, 2026-12-10). A seam at a tile edge would differ
  // by far more, on whole lines.
  expect(result.maxDiff).toBeLessThanOrEqual(2);
  expect(result.differing).toBeLessThan(result.total * 0.001);
});
