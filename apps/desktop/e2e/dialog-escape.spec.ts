import { expect, test } from '@playwright/test';
import { menu, openEditor } from './scenes';

// UI-13: Escape closes the modal dialogs (settings, shortcuts) and nothing else.

test('Escape closes the settings and the shortcuts dialog; the tool stays', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setTool('room');
  });
  for (const [item, dialog] of [
    ['panel.settings', 'settings-dialog'],
    ['panel.shortcuts', 'shortcuts-dialog'],
    ['help.about', 'about-dialog'],
  ] as const) {
    await menu(page, item);
    await expect(page.getByTestId(dialog)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(dialog)).toBeHidden();
    // The editor did not also react to the key (Escape there goes back to Navigate).
    await expect(page.getByTestId('tool-room')).toHaveClass(/active/);
  }
});
