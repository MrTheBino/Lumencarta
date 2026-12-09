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

test('editing a path: select, drag a point, insert and remove points, each one undo step', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'path.draw', {
    id: 'road',
    points: [
      { x: 1, y: 6 },
      { x: 4, y: 2 },
      { x: 8, y: 6 },
      { x: 11, y: 2 },
    ],
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.getByTestId('tool-path').click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const screen = (cx: number, cy: number) =>
    page.evaluate(
      ([x, y]) =>
        window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
      [cx, cy] as const,
    );
  const points = () =>
    page.evaluate(() =>
      (
        window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements[0]?.[
          'points'
        ] as { x: number; y: number }[]
      ).map((p) => [p.x / 256, p.y / 256]),
    );
  // Click on the drawn curve (its first straight piece) to select the path.
  const onCurve = await screen(1.75, 5);
  await page.mouse.click(box.x + onCurve.x, box.y + onCurve.y);
  // Drag the second control point from (4, 2) to (4, 1).
  const handle = await screen(4, 2);
  const target = await screen(4, 1);
  await page.mouse.move(box.x + handle.x, box.y + handle.y);
  await page.mouse.down();
  await page.mouse.move(box.x + target.x, box.y + target.y, { steps: 5 });
  await page.mouse.up();
  const after = await points();
  expect(after[1]?.[0]).toBeCloseTo(4, 1);
  expect(after[1]?.[1]).toBeCloseTo(1, 1);
  // Double-click the control polygon between (8, 6) and (11, 2) to insert a point.
  const mid = await screen(9.5, 4);
  await page.mouse.dblclick(box.x + mid.x, box.y + mid.y);
  expect(await points()).toHaveLength(5);
  // Right-click the first point to remove it.
  const firstPoint = await screen(1, 6);
  await page.mouse.click(box.x + firstPoint.x, box.y + firstPoint.y, { button: 'right' });
  expect(await points()).toHaveLength(4);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('path-edit.png');
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history,
  );
  expect(history?.undoSteps.slice(-3)).toEqual(['Change path', 'Change path', 'Change path']);
  await page.keyboard.press('Escape');
});
