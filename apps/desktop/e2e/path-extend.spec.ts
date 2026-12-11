import { expect, test, type Page } from '@playwright/test';
import { dispatch, mapPoint, openEditor } from './scenes';

// UI-15: extend a path beyond its ends; UI-14: the Map… button shows when its panel is open.

const points = (page: Page) =>
  page.evaluate(() =>
    (
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (e) => e.id === 'trail',
      )?.['points'] as { x: number; y: number }[]
    ).map((p) => [Math.round(p.x / 256), Math.round(p.y / 256)]),
  );

test('extend a path at its end and at its start, one undo step each; Escape cancels', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'path.draw', {
    id: 'trail',
    points: [
      { x: 16, y: 8 },
      { x: 20, y: 8 },
      { x: 22, y: 11 },
    ],
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.getByTestId('tool-path').click();
  // Select the path, then click its last point without moving it.
  const onPath = await mapPoint(page, 18, 8);
  await page.mouse.click(onPath.x, onPath.y);
  await expect(page.getByTestId('path-edit-hint')).toBeVisible();
  const end = await mapPoint(page, 22, 11);
  await page.mouse.click(end.x, end.y);
  for (const [x, y] of [
    [24, 13],
    [27, 13],
  ] as const) {
    const p = await mapPoint(page, x, y);
    await page.mouse.click(p.x, p.y);
  }
  await page.keyboard.press('Enter');
  expect(await points(page)).toEqual([
    [16, 8],
    [20, 8],
    [22, 11],
    [24, 13],
    [27, 13],
  ]);
  // At the start: the new points come before the first one, in path order.
  const start = await mapPoint(page, 16, 8);
  await page.mouse.click(start.x, start.y);
  const before = await mapPoint(page, 14, 6);
  await page.mouse.click(before.x, before.y);
  const far = await mapPoint(page, 12, 6);
  await page.mouse.dblclick(far.x, far.y); // a double click adds the point and finishes
  expect((await points(page)).slice(0, 3)).toEqual([
    [12, 6],
    [14, 6],
    [16, 8],
  ]);
  // Escape cancels an extension without changing the path.
  const length = (await points(page)).length;
  await page.mouse.click(start.x, start.y); // (16, 8) is no end any more; the new start is (12, 6)
  const newStart = await mapPoint(page, 12, 6);
  await page.mouse.click(newStart.x, newStart.y);
  const stray = await mapPoint(page, 9, 4);
  await page.mouse.click(stray.x, stray.y);
  await page.keyboard.press('Escape');
  expect(await points(page)).toHaveLength(length);
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.slice(-2)).toEqual(['Change path', 'Change path']);
});

test('the Map… button shows when the map panel is open (UI-14)', async ({ page }) => {
  await openEditor(page);
  const button = page.getByTestId('map-button');
  await expect(button).not.toHaveClass(/active/);
  await button.click();
  await expect(button).toHaveClass(/active/);
  await button.click();
  await expect(button).not.toHaveClass(/active/);
});
