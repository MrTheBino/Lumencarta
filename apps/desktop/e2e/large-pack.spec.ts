import { expect, test } from '@playwright/test';

// Phase 9 "Done when": a Lumencarta-format pack with at least 10,000 assets loads, is searchable in
// the asset browser and its assets can be placed. The pack is generated (CC0) at test time.
test('a 10,000-asset Lumencarta pack loads, is searchable and its assets can be placed', async ({
  page,
}) => {
  const started = Date.now();
  await page.goto('/?fixture=editor&largepack=10000');
  await page.waitForFunction(() => window.__lumencartaReady === true);
  const count = page.getByTestId('asset-count');
  // The 3 assets the browser lists from the mini pack by default, plus 10,000.
  await expect(count).toContainText('10,003 assets');
  const loadMs = Date.now() - started;
  await page.getByTestId('asset-search').fill('iron lantern');
  await expect(count).toContainText('50 assets');
  const thumbs = page.getByTestId('asset-thumb');
  await expect(thumbs.first().locator('img')).toBeVisible(); // thumbnail made from the pack image
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await thumbs.first().dragTo(page.getByTestId('map-canvas'), {
    targetPosition: { x: box.width / 2, y: box.height / 2 },
  });
  const placed = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements,
  );
  expect(placed).toEqual([
    expect.objectContaining({
      kind: 'asset',
      pack: 'lcbig001',
      path: expect.stringMatching(/iron_lantern|lantern_iron/),
    }),
  ]);
  console.info(`10,000-asset pack: editor ready with it after ${String(loadMs)} ms`);
});
