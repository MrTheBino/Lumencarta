import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, menu, openEditor } from './scenes';

// Q-179: File → Open recent.

/** Saves the open map under a name of its own, as "Save as" does. */
const saveAs = (page: Page, path: string, name: string) =>
  page.evaluate(
    async ([p, n]) => {
      const s = window.__lumencarta?.controller?.session;
      s?.dispatch({ type: 'map.setProperties', params: { name: n } });
      const result = await s?.save(p);
      if (!result?.ok) throw new Error('not saved');
    },
    [path, name] as const,
  );
const mapName = (page: Page) =>
  page.evaluate(() => window.__lumencarta?.controller?.session.document.state.name);
const listed = async (page: Page) => {
  await page.getByTestId('menu-file').click();
  await page.getByTestId('menu-item-file.recent').click();
  const names = await page
    .getByRole('menu', { name: 'Open recent' })
    .locator('.label')
    .allTextContents();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  return names.slice(0, -1); // without "Clear the list"
};

test('opened and saved maps are listed, newest first, and open by a click', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('menu-file').click();
  await expect(page.getByTestId('menu-item-file.recent')).toBeDisabled();
  await page.keyboard.press('Escape');
  await saveAs(page, '/maps/inn.lumencarta', 'The inn');
  await saveAs(page, '/maps/crypt.lumencarta', 'The crypt');
  expect(await listed(page)).toEqual(['crypt', 'inn']);

  await page.getByTestId('menu-file').click();
  await page.getByTestId('menu-item-file.recent').hover();
  await page.getByTestId('menu-item-file.recent.1').click();
  await expect.poll(() => mapName(page)).toBe('The inn');
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(await listed(page)).toEqual(['inn', 'crypt']);

  // Kept over a restart, until the list is cleared.
  await openEditor(page);
  expect(await listed(page)).toEqual(['inn', 'crypt']);
  await page.getByTestId('menu-file').click();
  await page.getByTestId('menu-item-file.recent').click();
  await page.getByTestId('menu-item-file.recent.clear').click();
  await page.getByTestId('menu-file').click();
  await expect(page.getByTestId('menu-item-file.recent')).toBeDisabled();
});

test('by keyboard: right opens the list, left and Escape go back to the menu', async ({ page }) => {
  await openEditor(page);
  await saveAs(page, '/maps/inn.lumencarta', 'The inn');
  await saveAs(page, '/maps/crypt.lumencarta', 'The crypt');
  await page.keyboard.press('Alt+f');
  const entry = page.getByTestId('menu-item-file.recent');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(entry).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('menu-item-file.recent.0')).toBeFocused();
  await page.keyboard.press('ArrowUp'); // round to the end of this list, not of the menu
  await expect(page.getByTestId('menu-item-file.recent.clear')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(entry).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(entry).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => mapName(page)).toBe('The inn');
});

test('unsaved changes are asked about first', async ({ page }) => {
  await openEditor(page);
  await saveAs(page, '/maps/inn.lumencarta', 'The inn');
  await saveAs(page, '/maps/crypt.lumencarta', 'The crypt');
  await dispatch(page, 'text.add', { text: 'new', x: 5, y: 5 });
  await page.getByTestId('menu-file').click();
  await page.getByTestId('menu-item-file.recent').click();
  await page.getByTestId('menu-item-file.recent.1').click();
  await page.getByTestId('unsaved-cancel').click();
  expect(await mapName(page)).toBe('The crypt');
  expect(await listed(page)).toEqual(['crypt', 'inn']);
});

test('a map that is gone: says so, and goes from the list only when wanted', async ({ page }) => {
  await openEditor(page);
  await saveAs(page, '/maps/inn.lumencarta', 'The inn');
  await openEditor(page); // the files of the browser build are gone, the list stays
  const questions: string[] = [];
  let answer = false;
  page.on('dialog', (d) => {
    questions.push(d.message());
    void (answer ? d.accept() : d.dismiss());
  });
  const openIt = async () => {
    await page.getByTestId('menu-file').click();
    await page.getByTestId('menu-item-file.recent').click();
    await page.getByTestId('menu-item-file.recent.0').click();
  };
  await openIt();
  await expect.poll(() => questions.length).toBe(1);
  expect(questions[0]).toContain('"inn" cannot be opened');
  expect(await listed(page)).toEqual(['inn']);
  answer = true;
  await openIt();
  await page.getByTestId('menu-file').click();
  await expect(page.getByTestId('menu-item-file.recent')).toBeDisabled();
});

test('the list beside the File menu', async ({ page }) => {
  await openEditor(page);
  await saveAs(page, '/inn.lumencarta', 'x');
  await saveAs(
    page,
    '/home/someone/Documents/campaigns/winter in the far north/chapter 3/maps/ice cave.lumencarta',
    'x',
  );
  await saveAs(page, '/home/someone/maps/The old abbey.lumencarta', 'x');
  await page.getByTestId('menu-file').click();
  await page.getByTestId('menu-item-file.recent').click();
  await expectPanelScreenshot(page.getByRole('menu', { name: 'Open recent' }), 'menu-recent.png');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await menu(page, 'view.grid'); // the other menus work as before
});
