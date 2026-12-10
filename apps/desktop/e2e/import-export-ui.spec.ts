import { expect, test } from '@playwright/test';
import { openEditor } from './scenes';

test('export panel shows the image size and refuses WebP beyond its limit', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('export-button').click();
  const panel = page.getByTestId('export-panel');
  await expect(panel).toBeVisible();
  // The fixture map is 30 × 20 cells at 256 px per cell.
  await expect(page.getByTestId('export-size')).toContainText('7680 × 5120 px');
  await expect(page.getByTestId('export-size')).toContainText('Foundry draws its own grid');
  await panel.getByLabel('Pixels per grid cell').fill('100');
  await expect(page.getByTestId('export-size')).toContainText('3000 × 2000 px');
  await page.getByTestId('export-format').selectOption('webp');
  await panel.getByLabel('Pixels per grid cell').fill('1024');
  await expect(page.getByTestId('export-size')).toContainText('WebP allows at most 16383 px');
  await expect(panel.getByRole('button', { name: 'Export…' })).toBeDisabled();
  await expect(panel).toHaveScreenshot('export-panel.png');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toBeHidden();
});
