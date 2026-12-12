import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, menu, openEditor } from './scenes';

// UI-29: a new map, opening another and quitting ask first when something is not saved.

const rooms = (page: Page) =>
  page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.length,
  );
const drawRoom = (page: Page, x = 2) =>
  dispatch(page, 'room.add', { shape: { type: 'rectangle', x, y: 2, width: 4, height: 3 } });
const dialog = (page: Page) => page.getByTestId('unsaved-dialog');
/** Asks like the window's close button; the answer arrives in `window.__quit`. */
const quit = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __quit?: boolean | null };
    w.__quit = null;
    void window.__lumencarta?.mayQuit?.().then((ok) => (w.__quit = ok));
  });
const quitAnswer = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as unknown as { __quit?: boolean }).__quit));

test('nothing unsaved: no question', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'file.new');
  await expect(dialog(page)).toBeHidden();
  await quit(page);
  await quitAnswer(page).toBe(true);
});

test('a new map: Cancel and Escape keep the map, Don’t save leaves it', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  await menu(page, 'file.new');
  await expect(dialog(page)).toContainText('Save the changes to “Untitled map”?');
  await page.getByTestId('unsaved-cancel').click();
  await expect(dialog(page)).toBeHidden();
  expect(await rooms(page)).toBe(1);

  await page.keyboard.press('Control+n');
  await expect(page.getByTestId('unsaved-save')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(await rooms(page)).toBe(1);

  await menu(page, 'file.new');
  await page.getByTestId('unsaved-discard').click();
  await expect.poll(() => rooms(page)).toBe(0);
});

test('Save saves the map first; a save that does not happen keeps the map', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  // No file yet, and the browser build has no file dialog: as if the user cancelled it.
  await menu(page, 'file.new');
  await page.getByTestId('unsaved-save').click();
  await expect(dialog(page)).toBeHidden();
  expect(await rooms(page)).toBe(1);

  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.save('/maps/house.lumencarta'),
  );
  await drawRoom(page, 10);
  await menu(page, 'file.new');
  await page.getByTestId('unsaved-save').click();
  await expect.poll(() => rooms(page)).toBe(0);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.open('/maps/house.lumencarta', true),
  );
  expect(await rooms(page)).toBe(2);
});

test('opening another map asks too', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  await menu(page, 'file.open');
  await expect(dialog(page)).toBeVisible();
  await page.getByTestId('unsaved-cancel').click();
  expect(await rooms(page)).toBe(1);
});

test('while it asks, keys do not reach the editor', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  await menu(page, 'file.new');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('r'); // the room tool
  await page.keyboard.press('Control+z');
  await page.getByTestId('unsaved-cancel').click();
  await expect(page.getByTestId('tool-room')).not.toHaveClass(/active/);
  expect(await rooms(page)).toBe(1);
});

test('quitting asks about the map, then about the pack', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  await page.evaluate(() => window.__lumencarta?.packEditor?.setMeta({ name: 'My pack' }));

  await quit(page);
  await expect(dialog(page)).toContainText('“Untitled map”');
  await page.getByTestId('unsaved-cancel').click();
  await quitAnswer(page).toBe(false);

  await quit(page);
  await page.getByTestId('unsaved-discard').click();
  await expect(dialog(page)).toContainText('“My pack”');
  await page.getByTestId('unsaved-cancel').click();
  await quitAnswer(page).toBe(false);
  expect(await rooms(page)).toBe(1); // the map is still there

  await quit(page);
  await page.getByTestId('unsaved-discard').click();
  await expect(dialog(page)).toContainText('“My pack”');
  await page.getByTestId('unsaved-discard').click();
  await quitAnswer(page).toBe(true);
});

test('the pack editor asks before a new pack', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  const name = () => page.evaluate(() => window.__lumencarta?.packEditor?.draft.meta.name);
  await page.getByTestId('pack-new').click();
  await expect(dialog(page)).toBeHidden(); // nothing in it yet
  await page.evaluate(() => window.__lumencarta?.packEditor?.setMeta({ name: 'My pack' }));
  await page.getByTestId('pack-new').click();
  await page.getByTestId('unsaved-cancel').click();
  expect(await name()).toBe('My pack');
  await page.getByTestId('pack-new').click();
  await page.getByTestId('unsaved-discard').click();
  await expect.poll(name).not.toBe('My pack');
});

test('the question', async ({ page }) => {
  await openEditor(page);
  await drawRoom(page);
  await menu(page, 'file.new');
  await expectPanelScreenshot(dialog(page), 'unsaved-dialog.png');
});
