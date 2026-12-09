import { expect, test, type Page } from '@playwright/test';

async function openEditor(page: Page): Promise<{ x: number; y: number; cell: number }> {
  await page.goto('/?fixture=editor');
  await page.waitForFunction(() => window.__lumencartaReady === true);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  // The new 30×20 map is fitted into the 960×640 canvas with 24 px padding: 29.6 px per cell.
  const cell = (960 - 48) / 30;
  return { x: box.x + (960 - 30 * cell) / 2, y: box.y + (640 - 20 * cell) / 2, cell };
}

async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await window.__lumencarta?.controller?.whenIdle();
  });
  await page.waitForTimeout(150);
}

const history = (page: Page) =>
  page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoSteps);

test('draws rooms, cuts and walls with the mouse; each shape is one undo step', async ({
  page,
}) => {
  const m = await openEditor(page);
  const at = (cx: number, cy: number) => ({ x: m.x + cx * m.cell, y: m.y + cy * m.cell });
  await page.keyboard.press('s'); // snap to half cells

  // Room: rectangle by dragging.
  await page.keyboard.press('r');
  let a = at(2, 2);
  let b = at(9, 7);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();

  // Circle overlapping it: ellipse with Shift.
  await page.getByTestId('shape-ellipse').click();
  a = at(8, 5);
  b = at(12, 9);
  await page.mouse.move(a.x, a.y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');

  // Polygon by clicks, finished by clicking the first point.
  await page.getByTestId('shape-polygon').click();
  for (const [cx, cy] of [
    [16, 2],
    [24, 3],
    [20, 8],
    [16, 2],
  ] as const) {
    const p = at(cx, cy);
    await page.mouse.click(p.x, p.y);
  }

  // Cut a square out of the first room.
  await page.keyboard.press('c');
  await page.getByTestId('shape-rectangle').click();
  a = at(4, 4);
  b = at(6, 6);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();

  // Free wall: click points, Enter.
  await page.keyboard.press('w');
  for (const [cx, cy] of [
    [3, 13],
    [10, 16],
    [16, 12],
  ] as const) {
    const p = at(cx, cy);
    await page.mouse.click(p.x, p.y);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('v');

  expect(await history(page)).toEqual([
    'Add room',
    'Add room',
    'Add room',
    'Cut out of rooms',
    'Draw wall',
  ]);
  const rooms = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'room',
      ).length,
  );
  expect(rooms).toBe(2); // rectangle and circle merged; polygon separate
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('tools-drawn.png');

  // Escape cancels a shape in progress without creating anything.
  await page.keyboard.press('w');
  const p = at(20, 15);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  expect(await history(page)).toHaveLength(5);
});
