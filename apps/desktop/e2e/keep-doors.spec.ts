import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 10, UI-8: a corridor drawn from door to door keeps the doors.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** The maintainer's case: two rooms, a door in each, facing each other. */
async function twoRooms(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 7 },
    }),
  );
  await dispatch(page, 'room.add', { id: 'left', shape: rect(1, 1, 3, 4) });
  await dispatch(page, 'room.add', { id: 'right', shape: rect(7, 2, 3, 3) });
  await dispatch(page, 'door.place', { id: 'd1', near: { x: 4, y: 3 } });
  await dispatch(page, 'door.place', { id: 'd2', near: { x: 7, y: 3 } });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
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

async function drawCorridor(page: Page): Promise<void> {
  await page.keyboard.press('r');
  const a = await at(page, 4, 2.5);
  const b = await at(page, 7, 3.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await settled(page);
}

const doorIds = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements ?? [])
      .filter((e) => e.kind === 'portal')
      .map((e) => e.id),
  );

test('a corridor drawn from door to door keeps both doors (on by default)', async ({ page }) => {
  await openEditor(page);
  await twoRooms(page);
  await page.keyboard.press('s'); // snap
  await page.keyboard.press('r');
  await expect(page.getByTestId('keep-doors')).toBeChecked();
  await drawCorridor(page);
  expect(await doorIds(page)).toEqual(['d1', 'd2']);
  await expect(page.locator('canvas')).toHaveScreenshot('keep-doors.png');
  // One undo step brings the two rooms back.
  await page.keyboard.press('Control+z');
  const rooms = await page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'room',
      ).length,
  );
  expect(rooms).toBe(2);
});

test('with "Keep doors" off the seam is open and the doors go', async ({ page }) => {
  await openEditor(page);
  await twoRooms(page);
  await page.keyboard.press('s');
  await page.keyboard.press('r');
  await page.getByTestId('keep-doors').uncheck();
  await drawCorridor(page);
  expect(await doorIds(page)).toEqual([]);
  // Not silently: the editor says which doors went and how to keep them.
  await expect(page.getByRole('alert')).toContainText('removed because their wall is now inside');
});

test('a corridor drawn into the rooms keeps the doors too (report of 2026-12-10)', async ({
  page,
}) => {
  await openEditor(page);
  await twoRooms(page);
  await page.keyboard.press('s');
  await page.keyboard.press('r');
  const a = await at(page, 3.5, 2.5);
  const b = await at(page, 7.5, 3.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  expect(await doorIds(page)).toEqual(['d1', 'd2']);
});

test('rooms joined by a corridor keep their own floors (UI-9)', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 7 },
    }),
  );
  await dispatch(page, 'room.add', { id: 'left', shape: rect(1, 1, 3, 4) });
  await dispatch(page, 'room.add', {
    id: 'right',
    shape: rect(7, 2, 3, 3),
    floor: { builtin: 'floor-wood' },
  });
  await dispatch(page, 'door.place', { id: 'd1', near: { x: 4, y: 3 } });
  await dispatch(page, 'door.place', { id: 'd2', near: { x: 7, y: 3 } });
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: rect(4, 2.5, 3, 1),
    floor: { builtin: 'floor-cave' },
    keepDoors: true,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('merge-floors.png');
});
