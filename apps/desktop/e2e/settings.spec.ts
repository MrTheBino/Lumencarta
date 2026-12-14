import { expect, test } from '@playwright/test';
import { expectPanelScreenshot, menu, openEditor } from './scenes';

// Phase 11, P11-02: one Settings dialog; the settings survive a restart (here: a reload).

test('settings are saved, survive a restart and apply', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'panel.settings');
  const dialog = page.getByTestId('settings-dialog');
  await dialog.getByTestId('settings-autosave-minutes').fill('5');
  await dialog.getByTestId('settings-autosave-minutes').dispatchEvent('change');
  await dialog.getByTestId('settings-width').fill('40');
  await dialog.getByTestId('settings-width').dispatchEvent('change');
  await dialog.getByTestId('settings-cell-size').fill('140');
  await dialog.getByTestId('settings-cell-size').dispatchEvent('change');
  await dialog.getByTestId('settings-grid').uncheck();
  await dialog.getByTestId('settings-snap').check();
  await dialog.getByTestId('settings-save').click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await page.waitForFunction(() => window.__lumencartaReady === true);
  const ui = await page.evaluate(() => {
    const c = window.__lumencarta?.controller as unknown as {
      ui: { settings: unknown; gridVisible: boolean; snap: boolean };
    };
    return { settings: c.ui.settings, grid: c.ui.gridVisible, snap: c.ui.snap };
  });
  expect(ui).toEqual({
    settings: {
      autosaveMinutes: 5,
      newMap: { widthCells: 40, heightCells: 20, cellSizePx: 140 },
      gridAtStart: false,
      snapAtStart: true,
      floorBelow: true,
      webpQuality: 90,
      gradients: [],
      recentMaps: [],
    },
    grid: false,
    snap: true,
  });
  // A new map takes the size from the settings.
  await page.evaluate(() => window.__lumencarta?.controller?.newMap());
  const map = await page.evaluate(() => window.__lumencarta?.controller?.session.document.state);
  expect(map).toMatchObject({ widthCells: 40, heightCells: 20, cellSizePx: 140 });
});

test('switching autosave off and Cancel keeping the old values', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'panel.settings');
  const dialog = page.getByTestId('settings-dialog');
  await dialog.getByTestId('settings-autosave').uncheck();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await menu(page, 'panel.settings');
  await expect(dialog.getByTestId('settings-autosave')).toBeChecked();
  await dialog.getByTestId('settings-autosave').uncheck();
  await dialog.getByTestId('settings-save').click();
  const minutes = await page.evaluate(
    () =>
      (
        window.__lumencarta?.controller as unknown as {
          ui: { settings: { autosaveMinutes: number } };
        }
      ).ui.settings.autosaveMinutes,
  );
  expect(minutes).toBe(0);
});

test('the Settings dialog', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'panel.settings');
  // Approved as reference in Q-080.
  await expectPanelScreenshot(page.getByTestId('settings-dialog'), 'settings-dialog.png');
});
