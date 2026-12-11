import { expect, test } from '@playwright/test';
import { canvasImage, dispatch, expectPanelScreenshot, menu, openEditor, settled } from './scenes';

test('terrain: soft and hard strokes across 4 textures, a fill, a room on top', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'terrain.paint', {
    slot: 2,
    points: [
      { x: 1, y: 1 },
      { x: 5, y: 2 },
      { x: 7, y: 1 },
    ],
    size: 2.5,
    softness: 0.8,
  });
  await dispatch(page, 'terrain.paint', {
    slot: 3,
    points: [{ x: 9, y: 5 }],
    size: 4,
    softness: 0,
  });
  await dispatch(page, 'terrain.paint', {
    slot: 4,
    points: [
      { x: 1, y: 6 },
      { x: 6, y: 7 },
    ],
    size: 2,
    softness: 0.4,
    fray: 1,
  });
  await dispatch(page, 'terrain.fill', {
    slot: 3,
    shape: { type: 'rectangle', x: 9, y: 0, width: 3, height: 2 },
    softEdge: 0.5,
  });
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 3, y: 3, width: 3, height: 2 },
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('terrain.png');
});

test('terrain tool: a mouse stroke is exactly one undo step and matches its preview', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('tool-terrain').click();
  await expect(page.getByTestId('terrain-panel')).toBeVisible();
  await page.getByTestId('terrain-slot-3').click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + 380, box.y + 380);
  await page.mouse.down();
  // While dragging, the stroke is visible but not yet in the history.
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 380 + i * 40, box.y + 380 + i * 10);
  const during = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return c?.session.document.history.undoSteps.length;
  });
  await settled(page);
  const preview = await canvasImage(page);
  await page.mouse.up();
  await settled(page);
  const after = await canvasImage(page);
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history,
  );
  expect(during).toBe(0);
  expect(history?.undoSteps).toEqual(['Paint terrain']);
  expect(after.equals(preview)).toBe(true); // the command gives exactly the preview
  await expectPanelScreenshot(page.getByTestId('terrain-panel'), 'terrain-tool.png');
  await menu(page, 'edit.undo');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements
            .length,
      ),
    )
    .toBe(0);
});

test('the floor style list offers floor textures only (no doors, terrain or paths)', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('tool-room').click();
  await page.getByTestId('floor-style').click();
  const options = await page
    .getByTestId('texture-picker')
    .getByTestId('texture-option')
    .evaluateAll((tiles) => tiles.map((t) => t.getAttribute('title') ?? ''));
  expect(options.filter((o) => /door|window|terrain|dirt|grass|trail|cobble/i.test(o))).toEqual([]);
  expect(options).toContain('Flagstones (Built-in)');
});
