import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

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
