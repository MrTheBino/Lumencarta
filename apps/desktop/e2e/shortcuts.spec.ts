import { expect, test } from '@playwright/test';
import { SHORTCUTS } from '../src/editor/shortcuts';
import { dispatch, openEditor } from './scenes';

// Phase 11, P11-01: one table of shortcuts drives the keys, the tool tips and the overview.

test('every shortcut has an action, and the overview lists them all', async ({ page }) => {
  await openEditor(page);
  const actions = await page.evaluate(() => window.__lumencarta?.controller?.shortcutActionIds());
  expect([...(actions ?? [])].sort()).toEqual(SHORTCUTS.map((s) => s.id).sort());
  await page.keyboard.press('Shift+?');
  const dialog = page.getByTestId('shortcuts-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('shortcut-row')).toHaveCount(SHORTCUTS.length);
  await dialog.getByTestId('shortcuts-search').fill('zoom');
  await expect(dialog.getByTestId('shortcut-row')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});

test('keys switch tools, open panels, zoom and undo', async ({ page }) => {
  await openEditor(page);
  interface Ui {
    ui: { tool: string; zoom: number };
  }
  // The fields are read inside the page: the state object itself does not serialise.
  const ui = () =>
    page.evaluate(() => {
      const c = window.__lumencarta?.controller as unknown as Ui | undefined;
      return { tool: c?.ui.tool, zoom: c?.ui.zoom };
    });
  const tool = async () => (await ui()).tool;
  await page.keyboard.press('r');
  expect(await tool()).toBe('room');
  await expect(page.getByTestId('tool-room')).toHaveAttribute('title', /\(R\)$/);
  await page.keyboard.press('Escape');
  expect(await tool()).toBe('navigate');

  await page.keyboard.press('Control+,');
  await expect(page.getByTestId('settings-dialog')).toBeVisible();
  await page.getByTestId('settings-dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.keyboard.press('Control+l');
  await expect(page.getByTestId('layer-bar').getByTestId('layer-add')).toBeHidden();
  await page.keyboard.press('Control+l');
  await expect(page.getByTestId('layer-bar').getByTestId('layer-add')).toBeVisible();

  const zoom = async () => (await ui()).zoom ?? 0;
  const before = await zoom();
  await page.keyboard.press('+');
  expect(await zoom()).toBeCloseTo(before * 1.25, 5);
  await page.keyboard.press('0');
  expect(await zoom()).toBeCloseTo(before, 5);

  await dispatch(page, 'floor.add', { name: 'Upper', layerId: 'l2' });
  await page.keyboard.press('Control+z');
  const floors = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.state.floors.length,
  );
  expect(floors).toBe(1);
});

test('the shortcuts overview', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openEditor(page);
  await page.keyboard.press('F1');
  // Approved as reference in Q-080.
  await expect(page.getByTestId('shortcuts-dialog')).toHaveScreenshot('shortcuts-dialog.png');
});
