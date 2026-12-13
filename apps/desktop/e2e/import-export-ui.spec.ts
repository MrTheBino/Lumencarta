import { expect, test } from '@playwright/test';
import { expectPanelScreenshot, menu, openEditor } from './scenes';

test('export panel shows the image size and refuses WebP beyond its limit', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'file.export');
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
  await expectPanelScreenshot(panel, 'export-panel.png');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toBeHidden();
});

test('the export panel shows the progress while the image is made (UI-21)', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'file.export');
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

test('WebP images and scenes have a quality, remembered from the last export (Q-175)', async ({
  page,
}) => {
  await openEditor(page);
  const written = () =>
    page.evaluate(() => {
      const c = window.__lumencarta?.controller;
      const sink = c?.exportSink as unknown as {
        last: { format: string; quality: number | null } | null;
        packages: Map<string, { images: Map<string, { quality: number | null }> }>;
      };
      return {
        last: sink.last && [sink.last.format, sink.last.quality],
        scenes: [...sink.packages.values()]
          .flatMap((p) => [...p.images.values()])
          .map((i) => i.quality),
      };
    });
  const open = async (format: string) => {
    await menu(page, 'file.export');
    await page.getByTestId('export-format').selectOption(format);
    await page.getByTestId('export-image-size').selectOption('2048');
  };
  const panel = page.getByTestId('export-panel');
  const quality = page.getByTestId('export-quality');
  const run = async () => {
    await panel.getByRole('button', { name: 'Export…' }).click();
    await expect(panel).toBeHidden();
  };
  await open('png');
  await expect(quality).toBeHidden(); // a PNG is always exact
  await run();
  expect((await written()).last).toEqual(['png', null]);

  await open('webp');
  await expect(quality).toHaveValue('90');
  await quality.fill('101');
  await panel.getByRole('button', { name: 'Export…' }).click();
  await expect(panel).toBeVisible(); // out of range: the field says so
  await quality.fill('75');
  await run();
  expect((await written()).last).toEqual(['webp', 75]);

  await open('lcscene');
  await expect(quality).toHaveValue('75');
  await page.getByTestId('export-lossless').check();
  await expect(quality).toBeDisabled();
  await run();
  expect((await written()).scenes).toEqual([null]);
  await open('webp');
  await expect(page.getByTestId('export-lossless')).toBeChecked();
});
