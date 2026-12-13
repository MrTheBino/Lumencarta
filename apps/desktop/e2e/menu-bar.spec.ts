import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectPanelScreenshot, menu, openEditor } from './scenes';

// UI-23 (Q-136): the menu bar, drawn by the app; each entry runs what its button or shortcut does.

test('menus open by click, run their entry and close; switches show their state', async ({
  page,
}) => {
  await openEditor(page);
  const bar = page.getByTestId('menu-bar');
  await expect(bar).toBeVisible();
  // Map → Map properties… opens the map panel.
  await page.getByTestId('menu-map').click();
  await page.getByTestId('menu-item-map.properties').click();
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(page.getByTestId('map-properties')).toBeVisible();
  // View → Grid is a switch with a check mark.
  await page.getByTestId('menu-view').click();
  const grid = page.getByTestId('menu-item-view.grid');
  await expect(grid).toHaveAttribute('aria-checked', 'true');
  await grid.click();
  await page.getByTestId('menu-view').click();
  await expect(grid).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  // Edit → Undo is off while there is nothing to undo.
  await page.getByTestId('menu-edit').click();
  await expect(page.getByTestId('menu-item-edit.undo')).toBeDisabled();
  // A click beside the menu closes it.
  await page.mouse.click(600, 400);
  await expect(page.getByRole('menu')).toBeHidden();
});

test('Alt+letter opens a menu; arrows move, Enter runs, Escape closes (UI-23)', async ({
  page,
}) => {
  await openEditor(page);
  await page.keyboard.press('Alt+v');
  const view = page.getByRole('menu', { name: 'View' });
  await expect(view).toBeVisible();
  await expect(page.getByTestId('menu-item-view.grid')).toBeFocused();
  await page.keyboard.press('ArrowDown'); // Snap to the grid
  const snap = page.getByTestId('menu-item-view.snap');
  const before = await snap.getAttribute('aria-checked');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeHidden();
  await page.keyboard.press('Alt+v');
  await expect(snap).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await page.keyboard.press('Escape');
  // Right goes to the next menu; Escape closes without leaving the editor's tool.
  await page.keyboard.press('Alt+f');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menu', { name: 'Edit' })).toBeVisible();
  // With a drawing tool, the editor's Escape would go back to Navigate.
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setTool('room');
  });
  await page.keyboard.press('Alt+e');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(page.getByTestId('tool-room')).toHaveClass(/active/);
});

test('the open File menu (UI-23)', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('menu-file').click();
  const menu = page.getByRole('menu', { name: 'File' });
  await expect(menu).toBeVisible();
  await expectPanelScreenshot(menu, 'menu-file.png');
});

test('the top bar keeps what the menu has not: areas, history, recording, status (UI-23)', async ({
  page,
}) => {
  await openEditor(page);
  await menu(page, 'file.record');
  const bar = page.getByTestId('top-bar');
  await expect(bar.getByTestId('recording-indicator')).toBeVisible();
  await expectPanelScreenshot(bar, 'top-bar.png');
});

test('Help → About Lumencarta opens a dialog with the version and licences (UI-24)', async ({
  page,
}) => {
  await openEditor(page);
  await menu(page, 'help.about');
  const dialog = page.getByTestId('about-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/Version \d+\.\d+\.\d+/);
  await expect(dialog).toContainText('MIT licence');
  await expectPanelScreenshot(dialog, 'about-dialog.png');
  // The licences of what the app contains (Q-176): the web parts, the Rust crates, the C code, the fonts.
  await dialog.getByTestId('about-licences').click();
  const licences = dialog.getByTestId('about-licences-text');
  for (const name of ['pixi.js', 'svelte', 'tauri', 'libwebp-sys', 'Noto Sans'])
    await expect(licences).toContainText(name);
  await expect(licences).toContainText('Copyright (c) 2010, Google Inc.');
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog).toContainText('MIT licence');
  await dialog.getByTestId('about-close').click();
  await expect(dialog).toBeHidden();
});

test('the window title names the version next to Lumencarta (UI-27)', async ({ page }) => {
  await openEditor(page);
  const { version } = JSON.parse(
    readFileSync(join(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { version: string };
  await expect(page).toHaveTitle(`Untitled map – Lumencarta ${version}`);
});
