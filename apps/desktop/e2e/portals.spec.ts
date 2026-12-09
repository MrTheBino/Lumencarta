import { expect, test } from '@playwright/test';
import { buildPortalScene, dispatch, openEditor, settled } from './scenes';

test('doors and windows on straight, angled and curved walls; secret door; moved room', async ({
  page,
}) => {
  await openEditor(page);
  await buildPortalScene(page);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('portals.png');
});

test('secret doors are marked in the editor (not in the map image, see export.spec)', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 6, heightCells: 4 },
    }),
  );
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 1, y: 1, width: 4, height: 2 },
  });
  await dispatch(page, 'door.place', { near: { x: 1, y: 2 }, portal: 'secret-door' });
  await dispatch(page, 'door.place', { near: { x: 3, y: 1 } });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('secret-door-marker.png');
});
