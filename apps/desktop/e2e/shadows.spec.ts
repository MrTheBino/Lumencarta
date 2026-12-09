import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };

test('object and wall shadows at the default strength; none and an own override', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 8, heightCells: 5 },
    }),
  );
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 0.5, y: 0.5, width: 7, height: 4 },
  });
  await dispatch(page, 'asset.place', { ...crate, x: 2 * 256, y: 2.5 * 256 });
  await dispatch(page, 'asset.place', { ...crate, x: 4 * 256, y: 2.5 * 256, shadow: 'none' });
  await dispatch(page, 'asset.place', {
    ...crate,
    x: 6 * 256,
    y: 2.5 * 256,
    rotation: 30,
    shadow: { distance: 0.25, softness: 0.15, strength: 0.7 },
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('shadows.png');
});
