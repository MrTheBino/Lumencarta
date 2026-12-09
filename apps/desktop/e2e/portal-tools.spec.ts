import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

const CELL = (960 - 48) / 30; // 30×20 map fitted into 960×640 with 24 px padding

async function origin(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return { x: box.x + (960 - 30 * CELL) / 2, y: box.y + (640 - 20 * CELL) / 2 };
}

const portals = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements ?? [])
      .filter((e) => e.kind === 'portal')
      .map((e) => ({
        id: e.id,
        host: e['host'] as { element: string },
        state: e['state'] as string,
      })),
  );

test('door on a round wall by clicking, window, move a room with its door, door menu, portal asset drop', async ({
  page,
}) => {
  await openEditor(page);
  const o = await origin(page);
  const at = (cx: number, cy: number) => ({ x: o.x + cx * CELL, y: o.y + cy * CELL });
  await dispatch(page, 'room.add', {
    id: 'tower',
    shape: { type: 'ellipse', cx: 6, cy: 6, rx: 3, ry: 3 },
  });
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 14, y: 3, width: 6, height: 4 },
  });

  // Door tool: click on the curved wall of the tower (left side).
  await page.keyboard.press('d');
  let p = at(3.05, 6.4);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
  // Window tool: click on the hall's top wall.
  await page.keyboard.press('o');
  p = at(17, 3);
  await page.mouse.click(p.x, p.y);
  let list = await portals(page);
  expect(list.map((x) => x.host.element)).toEqual(['tower', 'hall']);

  // Move tool: drag the tower 8 cells down; its door moves with it.
  await page.keyboard.press('m');
  const from = at(6, 6);
  const to = at(6, 14);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(history?.slice(-3)).toEqual(['Place door', 'Place window', 'Move room']);

  // Right-click the moved door: open it via the menu.
  await page.keyboard.press('v');
  const door = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const elements = c?.session.document.state.floors[0]?.layers[0]?.elements ?? [];
    const d = elements.find(
      (e) => e.kind === 'portal' && (e['host'] as { element: string }).element === 'tower',
    );
    return d?.id;
  });
  expect(door).toBeDefined();
  p = at(3.05, 14.4);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(page.getByTestId('portal-menu')).toBeVisible();
  await page.getByTestId('portal-menu').getByRole('button', { name: 'Open' }).click();
  list = await portals(page);
  expect(list.find((x) => x.id === door)?.state).toBe('open');

  // Drag a portal asset from the browser onto the hall's bottom wall: placed as a door.
  await page.getByTitle('Asset kind', { exact: true }).selectOption('portals');
  const target = at(16, 7);
  const canvasBox = await page.locator('canvas').boundingBox();
  if (!canvasBox) throw new Error('no canvas');
  await page
    .getByTestId('asset-thumb')
    .first()
    .dragTo(page.getByTestId('map-canvas'), {
      targetPosition: { x: target.x - canvasBox.x, y: target.y - canvasBox.y },
    });
  await expect.poll(async () => (await portals(page)).length).toBe(3);

  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('portal-tools.png');
});
