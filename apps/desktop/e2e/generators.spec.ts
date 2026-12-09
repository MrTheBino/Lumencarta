import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

test('generate_cave: a natural cave with smooth walls, one connected piece', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 16, heightCells: 10 } });
    c?.fit();
  });
  await dispatch(page, 'generate.cave', {
    region: { x: 0, y: 0, width: 16, height: 10 },
    seed: 4,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('generate-cave.png');
});

test('generate_rooms: rooms joined by corridors, doors where corridors meet rooms', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 24, heightCells: 16 } });
    c?.fit();
  });
  await dispatch(page, 'generate.rooms', {
    region: { x: 0, y: 0, width: 24, height: 16 },
    rooms: 6,
    seed: 2,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('generate-rooms.png');
});

test('apply_style "cave": cave floor, dark ambient light, torch-coloured lights', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 16, heightCells: 10 } });
    c?.fit();
  });
  await dispatch(page, 'generate.cave', {
    region: { x: 0, y: 0, width: 16, height: 10 },
    seed: 4,
  });
  await dispatch(page, 'light.add', { x: 4 * 256, y: 3 * 256, range: 4 });
  await dispatch(page, 'light.add', { x: 11 * 256, y: 6.5 * 256, range: 4 });
  await dispatch(page, 'style.apply', { style: 'cave' });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('style-cave.png');
});
