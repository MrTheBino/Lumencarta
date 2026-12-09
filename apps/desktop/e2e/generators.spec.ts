import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

test('generate_cave: a natural cave with smooth walls, one connected piece', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 16, heightCells: 10 } });
    c?.fit();
  });
  await dispatch(page, 'generate.cave', {
    region: { x: 0, y: 0, width: 16, height: 10 },
    seed: 4,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('generate-cave.png');
});
