import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// UI-11: paths run out softly at their ends and sides.

const line = (y: number) => [
  { x: 1, y },
  { x: 6, y: y - 1 },
  { x: 11, y },
];

test('soft ends and sides: a trail and cobbles run out in the grass, a hard path beside them', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 9 },
    }),
  );
  await dispatch(page, 'terrain.fill', {
    slot: 2,
    shape: { type: 'rectangle', x: 0, y: 0, width: 12, height: 9 },
  });
  await dispatch(page, 'path.draw', { points: line(2), width: 1.2 }); // hard, as before
  await dispatch(page, 'path.draw', {
    points: line(5),
    width: 1.2,
    fadeStart: 2,
    fadeEnd: 3,
    softEdge: 0.5,
  });
  await dispatch(page, 'path.draw', {
    points: line(8),
    width: 1.4,
    texture: { builtin: 'path-cobble' },
    fadeEnd: 2,
    softEdge: 0.3,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('path-soft.png');
});

test('the path panel changes the selected path, one undo step per change', async ({ page }) => {
  await openEditor(page);
  await dispatch(page, 'path.draw', { id: 'p', points: line(4) });
  await page.keyboard.press('p');
  await expect(page.getByTestId('path-panel')).toContainText('New paths');
  // Select the path by clicking on its last straight piece, from (8.5, 3.5) to (11, 4) (the
  // first piece lies under the path panel).
  const at = await page.evaluate(() =>
    window.__lumencarta?.controller?.toScreen({ x: 10 * 256, y: 3.8 * 256 }),
  );
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.click((box?.x ?? 0) + (at?.x ?? 0), (box?.y ?? 0) + (at?.y ?? 0));
  await expect(page.getByTestId('path-panel')).toContainText('Selected path');
  const end = page.getByTestId('path-fade-end');
  await end.fill('2');
  await end.dispatchEvent('change');
  const state = await page.evaluate(() => {
    const doc = window.__lumencarta?.controller?.session.document;
    return {
      path: doc?.state.floors[0]?.layers[0]?.elements[0],
      steps: doc?.history.undoSteps,
    };
  });
  expect(state.path).toMatchObject({ fadeEnd: 512 });
  expect(state.steps).toEqual(['Draw path', 'Change path']);
});
