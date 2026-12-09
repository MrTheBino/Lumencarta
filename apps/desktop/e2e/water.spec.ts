import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

test('water: a lake with an island and shoreline, a pond without, merged water', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'terrain.fill', {
    slot: 3,
    shape: { type: 'rectangle', x: 0, y: 0, width: 12, height: 8 },
  });
  await dispatch(page, 'water.add', {
    shape: { type: 'ellipse', cx: 3.5, cy: 3.5, rx: 3, ry: 2.5 },
  });
  await dispatch(page, 'water.add', {
    shape: { type: 'rectangle', x: 5.5, y: 4, width: 2, height: 2 },
  }); // merges
  await dispatch(page, 'water.subtract', {
    shape: { type: 'ellipse', cx: 3, cy: 3, rx: 0.8, ry: 0.6 },
  });
  await dispatch(page, 'water.add', {
    shape: { type: 'ellipse', cx: 9.5, cy: 3, rx: 1.8, ry: 1.8 },
    shoreline: false,
    deep: '1f4f8f',
    shallow: '6fa8dc',
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  const waters = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'water',
      ).length,
  );
  expect(waters).toBe(2);
  await expect(page.locator('canvas')).toHaveScreenshot('water.png');
});
