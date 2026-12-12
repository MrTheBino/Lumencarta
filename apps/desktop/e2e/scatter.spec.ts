import { expect, test } from '@playwright/test';
import {
  canvasImage,
  dispatch,
  expectPanelScreenshot,
  mapPoint,
  menu,
  openEditor,
  settled,
} from './scenes';

test('scatter brush: assets chosen in the browser, live preview equals the result, one undo step', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('asset-thumb').filter({ hasText: 'crate' }).first().click();
  await page
    .getByTestId('asset-thumb')
    .filter({ hasText: 'table' })
    .first()
    .click({ modifiers: ['ControlOrMeta'] }); // ⌘ on macOS, where Ctrl+click is a right click
  await page.getByTestId('tool-scatter').click();
  await expect(page.getByTestId('scatter-panel')).toContainText('crate');
  await expect(page.getByTestId('scatter-panel')).toContainText('table');
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + 420, box.y + 300);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 420 + i * 40, box.y + 300 + i * 15);
  await settled(page);
  const during = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps.length,
  );
  const preview = await canvasImage(page);
  await page.mouse.up();
  await settled(page);
  const after = await canvasImage(page);
  const state = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return {
      steps: c?.session.document.history.undoSteps,
      assets: c?.session.document.state.floors[0]?.layers[0]?.elements
        .filter((e) => e.kind === 'asset')
        .map((e) => e['path']),
    };
  });
  expect(during).toBe(0);
  expect(state.steps).toEqual(['Scatter objects']);
  expect(state.assets?.length).toBeGreaterThan(3);
  expect(new Set(state.assets).size).toBe(2);
  expect(after.equals(preview)).toBe(true);
});

test('shadow panel: every change of the map shadows is one undo step', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'map.shadows');
  const panel = page.getByTestId('shadow-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('shadow-strength').fill('0.8');
  await panel.getByTestId('shadow-strength').dispatchEvent('change');
  await panel.getByTestId('shadow-objects').uncheck();
  const result = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return {
      shadows: c?.session.document.state.shadows.objects,
      steps: c?.session.document.history.undoSteps,
    };
  });
  expect(result.shadows).toMatchObject({ strength: 0.8, enabled: false });
  expect(result.steps).toEqual(['Change shadows', 'Change shadows']);
  await expectPanelScreenshot(panel, 'shadow-panel.png');
});

test('scatter brush: keeps off a path, a pond and a house (Q-152)', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 20, heightCells: 13 },
    });
    c?.fit();
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 0, y: 10 },
      { x: 8, y: 7 },
      { x: 14, y: 11 },
      { x: 20, y: 8 },
    ],
    width: 1.5,
  });
  await dispatch(page, 'water.add', {
    shape: { type: 'ellipse', cx: 15, cy: 4, rx: 2.5, ry: 1.5 },
  });
  await dispatch(page, 'room.add', {
    id: 'house',
    shape: { type: 'rectangle', x: 5, y: 2, width: 4, height: 3 },
  });
  await settled(page);
  await page.getByTestId('asset-thumb').filter({ hasText: 'crate' }).first().click();
  await page.getByTestId('tool-scatter').click();
  const panel = page.getByTestId('scatter-panel');
  await panel.getByTestId('scatter-off-ground').check();
  await panel.getByTestId('scatter-off-objects').check();
  await panel.getByTestId('scatter-distance').fill('0.1');
  await page.evaluate(() => {
    const ui = window.__lumencarta?.ui;
    if (!ui) return;
    ui.scatterSize = 12;
    ui.scatterDensity = 1.2;
    ui.scatterSpacing = 0.5;
    ui.scatterScale = [0.4, 0.6];
  });
  await expectPanelScreenshot(panel, 'scatter-panel-keep-off.png');
  // The seed of a stroke is random; the picture needs the same one every time.
  await page.evaluate(() => {
    Math.random = () => 0.42;
  });
  const a = await mapPoint(page, 10, 6);
  const b = await mapPoint(page, 12, 6);
  await page.mouse.move(a.x, a.y);
  await settled(page);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  await settled(page);
  await page.evaluate(() => window.__lumencarta?.controller?.setTool('navigate'));
  const placed = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'asset',
      ).length,
  );
  expect(placed).toBeGreaterThan(40);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('scatter-keep-off.png');

  // A stroke inside the house keeps off its walls only.
  await page.getByTestId('tool-scatter').click();
  await page.evaluate(() => {
    const ui = window.__lumencarta?.ui;
    if (ui) ui.scatterSize = 2;
  });
  const inside = await mapPoint(page, 7, 3.5);
  await page.mouse.move(inside.x, inside.y);
  await page.mouse.down();
  await page.mouse.up();
  await settled(page);
  const after = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'asset',
      ).length,
  );
  expect(after).toBeGreaterThan(placed ?? 0);
});
