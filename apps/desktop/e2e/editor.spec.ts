import { expect, test, type Page } from '@playwright/test';
import { menu, menuItem } from './scenes';

async function openEditor(page: Page): Promise<void> {
  await page.goto('/?fixture=editor');
  await page.waitForFunction(() => window.__lumencartaReady === true);
}

/** Runs a command the way MCP would: through the session, not the UI. */
async function dispatchLikeMcp(page: Page, type: string, params: unknown): Promise<void> {
  await page.evaluate(
    ([t, p]) => {
      const controller = window.__lumencarta?.controller;
      if (!controller) throw new Error('editor not started');
      const result = controller.session.dispatch({ type: t, params: p });
      if (!result.ok) throw new Error(result.error.message);
    },
    [type, params] as const,
  );
}

const canvas = (page: Page) => page.locator('canvas');

test.describe('editor view', () => {
  test('shows the new map fitted with its grid', async ({ page }) => {
    await openEditor(page);
    await expect(canvas(page)).toHaveScreenshot('editor-new-map.png');
  });

  test('G hides the grid', async ({ page }) => {
    await openEditor(page);
    await page.keyboard.press('g');
    await expect(canvas(page)).toHaveScreenshot('editor-grid-hidden.png');
  });

  test('mouse wheel zooms around the cursor', async ({ page }) => {
    await openEditor(page);
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('no canvas');
    await page.mouse.move(box.x + 200, box.y + 150);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
    await expect(page.getByTestId('status')).toContainText('% ');
    await expect(canvas(page)).toHaveScreenshot('editor-zoomed.png');
  });
});

test.describe('history', () => {
  test('a change made like MCP appears in the UI history and can be undone and redone there', async ({
    page,
  }) => {
    await openEditor(page);
    const undo = await menuItem(page, 'edit.undo');
    await expect(undo).toBeDisabled();
    await page.keyboard.press('Escape');

    await dispatchLikeMcp(page, 'map.setProperties', { name: 'Crypt' });
    await menuItem(page, 'edit.undo');
    await expect(undo).toBeEnabled();
    await expect(undo).toContainText('Undo Change map properties');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('status')).toContainText('• Crypt');

    await page.getByTestId('history-toggle').click();
    await expect(page.getByTestId('history-list')).toContainText('Change map properties');

    await menu(page, 'edit.undo');
    await expect(page.getByTestId('status')).toContainText('Untitled map');
    await expect(await menuItem(page, 'edit.redo')).toBeEnabled();
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+Shift+Z');
    await expect(page.getByTestId('status')).toContainText('• Crypt');
  });

  test('map properties from the UI are one undo step and change the canvas', async ({ page }) => {
    await openEditor(page);
    await menu(page, 'map.properties');
    const panel = page.getByTestId('map-properties');
    await panel.getByLabel('Width (cells)').fill('10');
    await panel.getByLabel('Height (cells)').fill('10');
    await panel.getByRole('button', { name: 'Apply' }).click();
    await page.keyboard.press('f');
    await expect(canvas(page)).toHaveScreenshot('editor-10x10.png');

    await page.keyboard.press('Control+z');
    await page.keyboard.press('f');
    await expect(canvas(page)).toHaveScreenshot('editor-new-map.png');
  });

  test('invalid commands show an error instead of failing silently', async ({ page }) => {
    await openEditor(page);
    await page.evaluate(() => {
      window.__lumencarta?.controller?.dispatch({ type: 'floor.remove', params: { id: 'nope' } });
    });
    await expect(page.getByTestId('message')).toContainText('No floor with ID "nope"');
  });
});
