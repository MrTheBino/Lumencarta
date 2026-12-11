import { expect, test, type Page } from '@playwright/test';
import { menu, menuItem } from './scenes';

async function openEditor(page: Page): Promise<void> {
  await page.goto('/?fixture=editor');
  await page.waitForFunction(() => window.__lumencartaReady === true);
  await expect(page.getByTestId('asset-count')).toContainText('3 assets'); // mini pack objects
}

async function dispatch(page: Page, type: string, params: unknown): Promise<void> {
  await page.evaluate(
    ([t, p]) => {
      const result = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!result?.ok) throw new Error(result ? result.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await window.__lumencarta?.controller?.whenIdle();
  });
  await page.waitForTimeout(100); // one more frame after textures arrived
}

const canvas = (page: Page) => page.locator('canvas');

test.describe('asset browser', () => {
  test('lists the mini pack with thumbnails and filters by search, kind and set', async ({
    page,
  }) => {
    await openEditor(page);
    const thumbs = page.getByTestId('asset-thumb');
    await expect(thumbs).toHaveCount(3);
    await expect(thumbs.first().locator('img')).toHaveAttribute('src', /^blob:/);

    await page.getByTestId('asset-search').fill('table');
    await expect(thumbs).toHaveCount(1);
    await expect(thumbs.first()).toHaveAttribute('data-path', 'textures/objects/table_2x1.png');

    await page.getByTestId('asset-search').fill('');
    await page.getByTitle('Asset kind', { exact: true }).selectOption('terrain');
    await expect(thumbs).toHaveCount(1);
    await page.getByTitle('Asset kind', { exact: true }).selectOption('');
    await page.getByTitle('Set', { exact: true }).selectOption('Tavern');
    await expect(thumbs).toHaveCount(2);
  });

  test('the packs panel reports the loaded pack', async ({ page }) => {
    await openEditor(page);
    await menu(page, 'panel.packs');
    await expect(page.getByTestId('packs-panel')).toContainText('Mini Pack');
    await expect(page.getByTestId('packs-panel')).toContainText('This map uses 1 of 1 packs');
  });
});

test.describe('placing assets', () => {
  test('dragging a thumbnail onto the map places the asset as one undo step', async ({ page }) => {
    await openEditor(page);
    await page.getByTestId('asset-search').fill('crate');
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('no canvas');
    await page
      .getByTestId('asset-thumb')
      .first()
      .dragTo(page.getByTestId('map-canvas'), {
        targetPosition: { x: box.width / 2, y: box.height / 2 },
      });
    await expect(await menuItem(page, 'edit.undo')).toContainText('Undo Place asset');
    await page.keyboard.press('Escape');
    const placed = await page.evaluate(
      () => window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements,
    );
    expect(placed).toEqual([
      expect.objectContaining({
        kind: 'asset',
        pack: 'mini0001',
        path: 'textures/objects/crate_1x1.png',
      }),
    ]);
    await settled(page);
    await expect(canvas(page)).toHaveScreenshot('assets-dropped-crate.png');

    await menu(page, 'edit.undo');
    await settled(page);
    await expect(canvas(page)).toHaveScreenshot('editor-new-map.png');
  });

  test('draws assets at native size × cell size / 256 × scale, rotated, and missing ones as placeholders', async ({
    page,
  }) => {
    await openEditor(page);
    const base = {
      layerId: await page.evaluate(() => window.__lumencarta?.controller?.activeLayer()?.layerId),
    };
    await dispatch(page, 'asset.place', {
      ...base,
      pack: 'mini0001',
      path: 'textures/objects/crate_1x1.png',
      x: 384,
      y: 384,
    });
    await dispatch(page, 'asset.place', {
      ...base,
      pack: 'mini0001',
      path: 'textures/objects/table_2x1.png',
      x: 1536,
      y: 640,
      rotation: 90,
    });
    await dispatch(page, 'asset.place', {
      ...base,
      pack: 'mini0001',
      path: 'textures/objects/Barrel.WEBP',
      x: 2816,
      y: 384,
      scale: 2,
    });
    await dispatch(page, 'asset.place', {
      ...base,
      pack: 'not-installed',
      path: 'textures/objects/x.png',
      x: 4096,
      y: 2304,
    });
    await settled(page);
    await expect(canvas(page)).toHaveScreenshot('assets-sizes-rotation-placeholder.png');
  });
});
