import { expect, test, type Page } from '@playwright/test';
import { chooseTexture, dispatch, openEditor, settled } from './scenes';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };

async function scene(page: Page) {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'room.add', {
    id: 'room',
    shape: { type: 'rectangle', x: 4, y: 1, width: 5, height: 4 },
  });
  await dispatch(page, 'door.place', { id: 'door', near: { x: 6.5, y: 1 } });
  await dispatch(page, 'water.add', {
    id: 'lake',
    shape: { type: 'ellipse', cx: 10.2, cy: 6.2, rx: 1.5, ry: 1.2 },
  });
  await dispatch(page, 'asset.place', { id: 'crate', ...crate, x: 5 * 256, y: 3 * 256 });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.getByTestId('tool-select').click();
}

const at = async (page: Page, cx: number, cy: number) => {
  const box = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(
    ([x, y]) =>
      window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
    [cx, cy] as const,
  );
  return { x: (box?.x ?? 0) + p.x, y: (box?.y ?? 0) + p.y };
};
const element = (page: Page, id: string) =>
  page.evaluate(
    (i) =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (e) => e.id === i,
      ),
    id,
  );

test('select tool: picks objects, doors, rooms and water; their panel changes them', async ({
  page,
}) => {
  await scene(page);
  // The crate (on top of the room floor) wins over the room.
  let p = await at(page, 5, 3);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Object');
  await page.keyboard.press('x');
  expect(await element(page, 'crate')).toMatchObject({ mirror: true });
  await page.getByTestId('asset-rotation').fill('45');
  await page.getByTestId('asset-rotation').press('Enter');
  expect(await element(page, 'crate')).toMatchObject({ rotation: 45 });
  await page.getByTestId('asset-shadow').selectOption('none');
  expect(await element(page, 'crate')).toMatchObject({ shadow: 'none' });
  await settled(page);
  await expect(page.getByTestId('selection-panel')).toHaveScreenshot('select-object-panel.png');
  // Drag the crate one cell to the right: one undo step.
  const from = await at(page, 5, 3);
  const to = await at(page, 6, 3);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  expect(((await element(page, 'crate')) as unknown as { x: number }).x).toBeCloseTo(6 * 256, 0);
  // The door.
  p = await at(page, 6.5, 1);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Door');
  await page.getByTestId('portal-kind').selectOption('window');
  expect(await element(page, 'door')).toMatchObject({ portal: 'window' });
  // The room floor and its wall shadow.
  p = await at(page, 8, 4);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Room');
  await chooseTexture(page, 'room-floor', 'none');
  await page.getByTestId('room-shadow').uncheck();
  expect(await element(page, 'room')).toMatchObject({ floor: null, wallShadow: 'none' });
  // Water.
  p = await at(page, 10.2, 6.2);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Water');
  // Delete it with the key.
  await page.keyboard.press('Delete');
  expect(await element(page, 'lake')).toBeUndefined();
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(history?.slice(-8)).toEqual([
    'Change objects',
    'Change objects',
    'Change objects',
    'Change objects',
    'Change door or window',
    'Change room',
    'Change room',
    'Delete',
  ]);
  // Clicking empty space clears the selection.
  p = await at(page, 11.5, 0.5);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('selection-panel')).toBeHidden();
});

test('select tool: Shift adds objects; Ctrl+D duplicates them as one step', async ({ page }) => {
  await scene(page);
  await dispatch(page, 'asset.place', { id: 'crate2', ...crate, x: 7 * 256, y: 3 * 256 });
  let p = await at(page, 5, 3);
  await page.mouse.click(p.x, p.y);
  p = await at(page, 7, 3);
  await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('selection-panel')).toContainText('2 objects');
  await page.keyboard.press('Control+d');
  const count = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'asset',
      ).length,
  );
  expect(count).toBe(4);
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoLabel),
  ).toBe('Duplicate');
});

test('select tool: rotate and scale handles, and a selection box', async ({ page }) => {
  await scene(page);
  await dispatch(page, 'asset.place', { id: 'crate2', ...crate, x: 7 * 256, y: 3 * 256 });
  // Select the crate at (5, 3): one cell wide, so its top edge is at y 2.5 and the corners at ±0.5.
  let p = await at(page, 5, 3);
  await page.mouse.click(p.x, p.y);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('select-handles.png');
  // Scale: drag the lower right corner from (5.5, 3.5) to (6, 4): twice the distance from the centre.
  let from = await at(page, 5.5, 3.5);
  let to = await at(page, 6, 4);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  expect(((await element(page, 'crate')) as unknown as { scale: number }).scale).toBeCloseTo(2, 1);
  // Rotate: the rotate handle sits above the top edge (now y 2 at scale 2); drag it to the right
  // of the centre with Shift: a quarter turn, snapped to 15° steps.
  const top = await at(page, 5, 2);
  from = { x: top.x, y: top.y - 24 };
  to = await at(page, 7, 3);
  await page.keyboard.down('Shift');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect(((await element(page, 'crate')) as unknown as { rotation: number }).rotation).toBe(90);
  // Box: start on empty map area above the room and drag around both crates.
  from = await at(page, 4.5, 0.3);
  to = await at(page, 8.5, 4.5);
  p = await at(page, 11, 1);
  await page.mouse.click(p.x, p.y); // clear
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId('selection-panel')).toContainText('2 objects');
});
