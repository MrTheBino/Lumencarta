import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

async function scene(page: Page) {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 12, heightCells: 8 } });
    c?.fit();
  });
  await dispatch(page, 'room.add', {
    id: 'room',
    shape: { type: 'rectangle', x: 2, y: 1, width: 6, height: 5 },
  });
}

/** Screen position (page coordinates) of a map point given in cells. */
const at = async (page: Page, cx: number, cy: number) => {
  const box = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(
    ([x, y]) =>
      window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
    [cx, cy] as const,
  );
  return { x: (box?.x ?? 0) + p.x, y: (box?.y ?? 0) + p.y };
};

const lights = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors[0]?.layers ?? [])
      .flatMap((l) => l.elements)
      .filter((e) => e.kind === 'light'),
  );

test('light tool: a click places a light with the panel values, a drag sets the range', async ({
  page,
}) => {
  await scene(page);
  await page.keyboard.press('i');
  await expect(page.getByTestId('light-panel')).toBeVisible();
  await page.getByTestId('light-intensity').fill('1.5');
  await page.getByTestId('light-intensity').dispatchEvent('change');
  const click = await at(page, 4, 3);
  await page.mouse.click(click.x, click.y);
  const [first] = (await lights(page)) as unknown as { x: number; y: number }[];
  expect(first).toMatchObject({ range: 5, intensity: 1.5, color: 'ffe6b4' });
  // Screen to map conversion: within a hundredth of a pixel.
  expect(first?.x).toBeCloseTo(1024, 2);
  expect(first?.y).toBeCloseTo(768, 2);
  // Drag 3 cells: range 3, one undo step.
  const from = await at(page, 9, 4);
  const to = await at(page, 12, 4);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  // While dragging, the light is not in the document yet (it is shown as a preview).
  expect(await lights(page)).toHaveLength(1);
  await page.mouse.up();
  const placed = await lights(page);
  expect(placed).toHaveLength(2);
  const second = placed[1] as unknown as { x: number; y: number; range: number };
  expect(second.x).toBeCloseTo(9 * 256, 2);
  expect(second.y).toBeCloseTo(4 * 256, 2);
  expect(second.range).toBeCloseTo(3, 1);
  await page.keyboard.press('Control+z');
  expect(await lights(page)).toHaveLength(1);
});

test('select tool: picks a light by its marker, changes it in the panel, moves and deletes it', async ({
  page,
}) => {
  await scene(page);
  await dispatch(page, 'light.add', { id: 'lamp', x: 4 * 256, y: 3 * 256, range: 4 });
  await page.getByTestId('tool-select').click();
  const p = await at(page, 4, 3);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Light');
  await page.getByTestId('light-shadows').uncheck();
  expect((await lights(page))[0]).toMatchObject({ id: 'lamp', shadows: false });
  await page.getByTestId('light-range').fill('7');
  await page.getByTestId('light-range').dispatchEvent('change');
  expect((await lights(page))[0]).toMatchObject({ range: 7 });
  // Drag it one cell down.
  const to = await at(page, 4, 4);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const moved = (await lights(page))[0] as unknown as { x: number; y: number };
  expect(moved.x).toBeCloseTo(4 * 256, 2);
  expect(moved.y).toBeCloseTo(4 * 256, 2);
  await page.getByTestId('selection-delete').click();
  expect(await lights(page)).toEqual([]);
});

test('lighting panel: night and day set the ambient light; the export offers light variants', async ({
  page,
}) => {
  await scene(page);
  await page.getByTestId('export-button').click();
  await expect(page.getByTestId('export-light')).toHaveCount(0); // no light in the map
  await page.getByTestId('export-button').click();
  await page.getByTestId('lighting-button').click();
  await page.getByTestId('lighting-night').click();
  const lighting = () =>
    page.evaluate(() => window.__lumencarta?.controller?.session.document.state.lighting);
  expect(await lighting()).toMatchObject({ ambient: '4d4d4d' });
  await page.getByTestId('lighting-foundry').selectOption('full');
  expect(await lighting()).toMatchObject({ foundry: 'full' });
  await page.getByTestId('lighting-day').click();
  expect(await lighting()).toMatchObject({ ambient: 'ffffff' });
  await dispatch(page, 'light.add', { x: 1024, y: 768 });
  await page.getByTestId('export-button').click();
  await expect(page.getByTestId('export-light')).toBeVisible();
});

test('lights are marked in the editor (light tool), above the grid and unlit', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 3, heightCells: 2 } });
    c?.session.dispatch({ type: 'map.setLighting', params: { ambient: '808080' } });
    c?.fit();
  });
  await dispatch(page, 'light.add', { x: 256, y: 256, range: 1, color: 'ffb060' });
  await dispatch(page, 'light.add', { x: 2 * 256, y: 256, range: 1, color: '80beff' });
  await page.keyboard.press('i');
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('light-markers.png');
});
