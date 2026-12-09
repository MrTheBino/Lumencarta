import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

test('paths: open trail, closed cobble loop, a wide path, drawn under a room wall', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 7, y: 1, width: 4, height: 3 },
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 0.5, y: 7 },
      { x: 3, y: 4 },
      { x: 6, y: 6 },
      { x: 9, y: 2 },
    ],
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 4, y: 3 },
      { x: 1, y: 3 },
    ],
    closed: true,
    texture: { builtin: 'path-cobble' },
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 7, y: 7.5 },
      { x: 11.5, y: 5 },
    ],
    width: 0.8,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('paths.png');
});

test('path tool: clicked points become one path, one undo step', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('tool-path').click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const clicks: [number, number][] = [
    [300, 400],
    [450, 300],
    [600, 420],
  ];
  for (const [x, y] of clicks) await page.mouse.click(box.x + x, box.y + y);
  await page.keyboard.press('Enter');
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history,
  );
  expect(history?.undoSteps).toEqual(['Draw path']);
});
