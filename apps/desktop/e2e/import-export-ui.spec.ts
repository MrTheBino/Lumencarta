import { expect, test } from '@playwright/test';
import { openEditor } from './scenes';

test('export panel shows the image size and refuses WebP beyond its limit', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('export-button').click();
  const panel = page.getByTestId('export-panel');
  await expect(panel).toBeVisible();
  // The fixture map is 30 × 20 cells. The panel starts at 4096 px for the longest side (UI-20):
  // 136 whole pixels per cell.
  const ppg = panel.getByRole('spinbutton', { name: 'Pixels per grid cell' });
  await expect(ppg).toHaveValue('136');
  await expect(page.getByTestId('export-size')).toContainText('4080 × 2720 px');
  await expect(page.getByTestId('export-size')).toContainText('Foundry draws its own grid');
  await page.getByTestId('export-image-size').selectOption('8192');
  await expect(page.getByTestId('export-size')).toContainText('8190 × 5460 px');
  // Typing pixels per cell switches the size to "own".
  await ppg.fill('100');
  await expect(page.getByTestId('export-size')).toContainText('3000 × 2000 px');
  await expect(page.getByTestId('export-image-size')).toHaveValue('own');
  await page.getByTestId('export-format').selectOption('webp');
  await ppg.fill('1024');
  await expect(page.getByTestId('export-size')).toContainText('WebP allows at most 16383 px');
  await expect(panel.getByRole('button', { name: 'Export…' })).toBeDisabled();
  await expect(panel).toHaveScreenshot('export-panel.png');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toBeHidden();
});

test('the export panel shows the progress while the image is made (UI-21)', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('export-button').click();
  await expect(page.getByTestId('export-panel')).toBeVisible();
  // What the panel's progress bar shows in each drawn frame during an export.
  const shown = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const values: number[] = [];
    let running = true;
    const frame = () => {
      const bar = document.querySelector<HTMLProgressElement>(
        '[data-testid=export-panel] progress',
      );
      if (bar) values.push(bar.value);
      if (running) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    await c.exportMap({
      path: 'map.png',
      format: 'png',
      pixelsPerGrid: 256,
      grid: false,
      floorId: null,
      maxTile: 1024,
    });
    running = false;
    return values;
  });
  // Before UI-21 the export kept the window from drawing: no frame showed a value between.
  expect(shown.filter((v) => v > 0 && v < 1).length).toBeGreaterThanOrEqual(3);
});
