import { expect, test } from '@playwright/test';
import { canvasImage, expectPanelScreenshot, menu, openEditor, settled } from './scenes';

test('scatter brush: assets chosen in the browser, live preview equals the result, one undo step', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('asset-thumb').filter({ hasText: 'crate' }).first().click();
  await page
    .getByTestId('asset-thumb')
    .filter({ hasText: 'table' })
    .first()
    .click({ modifiers: ['ControlOrMeta'] }); // ⌘ on macOS, where Ctrl+click is a right click
  await page.getByTestId('tool-scatter').click();
  await expect(page.getByTestId('scatter-panel')).toContainText('crate');
  await expect(page.getByTestId('scatter-panel')).toContainText('table');
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + 420, box.y + 300);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 420 + i * 40, box.y + 300 + i * 15);
  await settled(page);
  const during = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps.length,
  );
  const preview = await canvasImage(page);
  await page.mouse.up();
  await settled(page);
  const after = await canvasImage(page);
  const state = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return {
      steps: c?.session.document.history.undoSteps,
      assets: c?.session.document.state.floors[0]?.layers[0]?.elements
        .filter((e) => e.kind === 'asset')
        .map((e) => e['path']),
    };
  });
  expect(during).toBe(0);
  expect(state.steps).toEqual(['Scatter objects']);
  expect(state.assets?.length).toBeGreaterThan(3);
  expect(new Set(state.assets).size).toBe(2);
  expect(after.equals(preview)).toBe(true);
});

test('shadow panel: every change of the map shadows is one undo step', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'map.shadows');
  const panel = page.getByTestId('shadow-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('shadow-strength').fill('0.8');
  await panel.getByTestId('shadow-strength').dispatchEvent('change');
  await panel.getByTestId('shadow-objects').uncheck();
  const result = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return {
      shadows: c?.session.document.state.shadows.objects,
      steps: c?.session.document.history.undoSteps,
    };
  });
  expect(result.shadows).toMatchObject({ strength: 0.8, enabled: false });
  expect(result.steps).toEqual(['Change shadows', 'Change shadows']);
  await expectPanelScreenshot(panel, 'shadow-panel.png');
});
