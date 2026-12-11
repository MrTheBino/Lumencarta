import { expect, test, type Page } from '@playwright/test';
import { chooseTexture, dispatch, expectPanelScreenshot, openEditor } from './scenes';

// Phase 10, UI-1: textures are chosen from previews; a selected room changes at once.

const room = (page: Page) =>
  page.evaluate(() =>
    window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
      (e) => e.kind === 'room',
    ),
  );

test('the picker shows previews, opens next to the tool bar and remembers recent textures', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('tool-room').click();
  await page.getByTestId('wall-style').click();
  const picker = page.getByTestId('texture-picker');
  await expect(picker).toBeVisible();
  // Next to the tool bar, not over it.
  const bar = await page.getByTestId('toolbar').boundingBox();
  const box = await picker.boundingBox();
  expect(box && bar && box.x >= bar.x + bar.width).toBe(true);
  // Every option has a preview image that loaded.
  const tiles = picker.getByTestId('texture-option');
  await expect(tiles.first().locator('img')).toBeVisible();
  // (They load one after another; a slower machine needs a moment, R-02.)
  await expect
    .poll(() =>
      tiles
        .locator('img')
        .evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
  // Search narrows the list; Escape closes it.
  await picker.getByTestId('texture-search').fill('wood');
  expect(await tiles.evaluateAll((t) => t.map((e) => e.getAttribute('data-key')))).toEqual([
    'b:wall-wood',
  ]);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();

  await chooseTexture(page, 'wall-style', 'b:wall-wood');
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 3, height: 3 },
    wall: await page.evaluate(() => ({ builtin: 'wall-wood' })),
  });
  await page.getByTestId('wall-style').click();
  await expect(picker.getByTestId('texture-recent').locator('button')).toHaveCount(1);
  await expect(picker.getByTestId('texture-recent')).toContainText('Wooden');
});

test('with a room selected, choosing a texture changes the room in one undo step', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
  });
  await page.getByTestId('tool-select').click();
  const canvas = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(() =>
    window.__lumencarta?.controller?.toScreen({ x: 4 * 256, y: 3.5 * 256 }),
  );
  if (!canvas || !p) throw new Error('no canvas');
  await page.mouse.click(canvas.x + p.x, canvas.y + p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Room');
  await chooseTexture(page, 'room-floor', 'b:floor-wood');
  await chooseTexture(page, 'room-wall', 'b:wall-wood');
  expect(await room(page)).toMatchObject({
    floor: { builtin: 'floor-wood' },
    wall: { builtin: 'wall-wood' },
  });
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.slice(-2)).toEqual(['Change room', 'Change room']);
  await chooseTexture(page, 'room-floor', 'none');
  expect(await room(page)).toMatchObject({ floor: null });
});

test('the picker window of the room floor', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('tool-room').click();
  await chooseTexture(page, 'floor-style', 'b:floor-wood');
  await page.getByTestId('floor-style').click();
  const picker = page.getByTestId('texture-picker');
  await expect(picker.locator('img').first()).toBeVisible();
  await expectPanelScreenshot(picker, 'texture-picker.png');
});

test('a long pack name does not squeeze the search field (UI-18)', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('tool-room').click();
  await page.getByTestId('wall-style').click();
  const picker = page.getByTestId('texture-picker');
  await expect(picker).toBeVisible();
  // A pack name as long as real ones get (the test pack's name is short).
  await picker.locator('select').evaluate((select) => {
    const option = document.createElement('option');
    option.textContent = 'Forgotten Adventures – Objects, Flora and Terrain Collection Vol. 35';
    select.append(option);
  });
  const search = await picker.getByTestId('texture-search').boundingBox();
  const list = await picker.locator('select').boundingBox();
  const box = await picker.boundingBox();
  if (!search || !list || !box) throw new Error('picker not laid out');
  expect(search.width).toBeGreaterThanOrEqual(list.width);
  expect(list.width).toBeLessThanOrEqual(box.width * 0.45);
});
