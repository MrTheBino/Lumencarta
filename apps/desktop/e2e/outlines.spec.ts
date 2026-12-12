import { expect, test, type Page } from '@playwright/test';
import {
  canvasImage,
  dispatch,
  expectPanelScreenshot,
  menuItem,
  openEditor,
  settled,
} from './scenes';

// UI-28: the outline view: the wall lines as exported, doors, windows, lights … over the dimmed map.

/** Two rooms with every kind of door, a window, a light, stairs, an opening, a roof and a pillar. */
async function scene(page: Page): Promise<void> {
  await openEditor(page);
  const rect = (x: number, y: number, width: number, height: number) => ({
    type: 'rectangle',
    x,
    y,
    width,
    height,
  });
  await page.evaluate(() => {
    const r = window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 18, heightCells: 12 },
    });
    if (!r?.ok) throw new Error('no map');
  });
  await dispatch(page, 'room.add', { id: 'hall', shape: rect(2, 2, 7, 5) });
  await dispatch(page, 'room.add', {
    id: 'tower',
    shape: { type: 'ellipse', cx: 13, cy: 4.5, rx: 2.5, ry: 2.5 },
  });
  await dispatch(page, 'door.place', { id: 'door', near: { x: 4, y: 2 } });
  await dispatch(page, 'door.place', { id: 'open', near: { x: 7, y: 2 } });
  await dispatch(page, 'door.place', { id: 'locked', near: { x: 2, y: 4.5 } });
  await dispatch(page, 'door.place', { id: 'secret', near: { x: 4, y: 7 }, portal: 'secret-door' });
  await dispatch(page, 'window.place', { id: 'window', near: { x: 7, y: 7 } });
  await dispatch(page, 'portal.setState', { id: 'open', state: 'open' });
  await dispatch(page, 'portal.setState', { id: 'locked', state: 'locked' });
  await dispatch(page, 'light.add', { id: 'lamp', x: 13 * 256, y: 4.5 * 256, range: 2 });
  await dispatch(page, 'asset.place', {
    id: 'pillar',
    pack: 'mini0001',
    path: 'textures/objects/Barrel.WEBP',
    x: 5.5 * 256,
    y: 4.5 * 256,
    blocksLight: true,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
}

const item = async (page: Page) => {
  const i = await menuItem(page, 'view.outlines');
  const checked = await i.getAttribute('aria-checked');
  await page.keyboard.press('Escape');
  return checked;
};

test('N and View → Outlines switch the view; it changes neither the map nor the export', async ({
  page,
}) => {
  // Two exports and four pictures of the canvas: 5 s alone, up to 30 s while all tests run. Only the
  // time is longer (decided by the maintainer 2026-12-12).
  test.setTimeout(60_000);
  await scene(page);
  const exported = () =>
    page.evaluate(async () => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as { last: { rgba: Uint8Array } | null };
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
      });
      let sum = 0;
      for (const v of sink.last?.rgba ?? []) sum = (sum * 31 + v) % 1_000_000_007;
      return sum;
    });
  const steps = () =>
    page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoSteps.length);
  const [image, undo] = [await exported(), await steps()];
  await page.getByRole('button', { name: 'Dismiss' }).click(); // the note about the export
  await settled(page);
  const normal = await canvasImage(page);

  await expect(page.getByTestId('outline-legend')).toBeHidden();
  await page.keyboard.press('n');
  await expect(page.getByTestId('outline-legend')).toBeVisible();
  expect(await item(page)).toBe('true');
  await settled(page);
  expect(await canvasImage(page)).not.toEqual(normal);
  expect(await exported()).toBe(image);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  expect(await steps()).toBe(undo);

  await (await menuItem(page, 'view.outlines')).click();
  await expect(page.getByTestId('outline-legend')).toBeHidden();
  await settled(page);
  expect(await canvasImage(page)).toEqual(normal);
});

test('walls, doors by state, secret door, window, light and a blocking object', async ({
  page,
}) => {
  await scene(page);
  await page.keyboard.press('n');
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('outlines.png');
});

test('zoomed in, the lines stay as thin as before', async ({ page }) => {
  await scene(page);
  await page.keyboard.press('n');
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    const p = c.toScreen({ x: 4.5 * 256, y: 3 * 256 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 3);
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('outlines-zoom.png');
});

test('the legend names the colours', async ({ page }) => {
  await scene(page);
  await page.keyboard.press('n');
  await expectPanelScreenshot(page.getByTestId('outline-legend'), 'outline-legend.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
});
