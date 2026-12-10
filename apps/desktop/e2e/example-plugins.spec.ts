import { expect, test, type Page } from '@playwright/test';
import { openWithExamples } from './example-plugins';
import { dispatch, settled } from './scenes';

// Phase 9 (P9-13): the example plugins in plugins/, bundled like `pnpm build:plugins`, in the app.

const assets = (page: Page) =>
  page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'asset',
      ) ?? [],
  );

test('random traps from the Plugins panel land on free floor cells of the room', async ({
  page,
}) => {
  await openWithExamples(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
  });
  await page.getByTestId('plugins-button').click();
  const panel = page.getByTestId('plugins-panel');
  await expect(panel.getByTestId('plugin-random-traps')).toContainText('Random traps');
  await expect(panel.getByTestId('plugin-export-json')).toContainText('Export map as JSON');
  await expect(panel.getByTestId('plugin-template')).toContainText('Add marker light');
  const entry = panel.getByTestId('plugin-entry-random-traps.scatter');
  await entry.locator('summary').click();
  await entry
    .getByRole('textbox')
    .first()
    .fill('{"pack":"mini0001","path":"textures/objects/crate_1x1.png"}');
  await entry.getByTestId('plugin-run').click();
  await expect.poll(async () => (await assets(page)).length).toBe(2);
  await settled(page);
  for (const trap of await assets(page)) {
    const [x, y] = [Number(trap['x']) / 256, Number(trap['y']) / 256];
    expect(x).toBeGreaterThan(2);
    expect(x).toBeLessThan(8);
    expect(y).toBeGreaterThan(2);
    expect(y).toBeLessThan(6);
  }
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoLabel,
  );
  expect(history).toBe('Scatter traps');
});

test('the Plugins panel lists the example plugins with their forms', async ({ page }) => {
  await openWithExamples(page);
  await page.getByTestId('plugins-button').click();
  const panel = page.getByTestId('plugins-panel');
  await expect(panel.getByTestId('plugin-random-traps')).toContainText('Random traps');
  await panel.getByTestId('plugin-entry-random-traps.scatter').locator('summary').click();
  // Approved as reference in Q-069.
  await expect(panel).toHaveScreenshot('plugins-panel.png');
});
