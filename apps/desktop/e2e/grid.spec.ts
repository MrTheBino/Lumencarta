import { expect, test } from '@playwright/test';

test('draws a 10×10 grid with 70 px cells', async ({ page }) => {
  await page.goto('/?fixture=grid');
  await page.waitForFunction(() => window.__lumencartaReady === true);
  await expect(page.locator('canvas')).toHaveScreenshot('grid-10x10.png');
});
