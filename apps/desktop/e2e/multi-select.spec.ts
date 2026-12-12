import { expect, test, type Page } from '@playwright/test';
import { dispatch, mapPoint, openEditor, settled } from './scenes';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };
const table = { pack: 'mini0001', path: 'textures/objects/table_2x1.png' };

/** A room with a door, a wall, a path, a lake, two lights and three objects on a 16 × 10 map. */
async function scene(page: Page) {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 16, heightCells: 10 },
    }),
  );
  const at = (x: number, y: number) => ({ x: x * 256, y: y * 256 });
  await dispatch(page, 'room.add', {
    id: 'room',
    shape: { type: 'rectangle', x: 10, y: 1, width: 4, height: 3 },
  });
  await dispatch(page, 'door.place', { id: 'door', near: { x: 12, y: 1 } });
  await dispatch(page, 'wall.draw', {
    id: 'wall',
    points: [
      { x: 10, y: 6 },
      { x: 13, y: 6 },
    ],
  });
  await dispatch(page, 'path.draw', {
    id: 'path',
    points: [
      { x: 10, y: 8 },
      { x: 13, y: 8 },
    ],
  });
  await dispatch(page, 'asset.place', { id: 'a', ...crate, ...at(6, 2) });
  await dispatch(page, 'asset.place', { id: 'b', ...table, ...at(7, 5), rotation: 90 });
  await dispatch(page, 'asset.place', { id: 'c', ...crate, ...at(5, 7) });
  await dispatch(page, 'light.add', { id: 'light', ...at(8, 8), range: 1 });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.keyboard.press('Control+l'); // the layer bar covers the lower right corner
  await page.getByTestId('tool-select').click();
  await settled(page);
}

const selection = (page: Page) =>
  page.evaluate(() =>
    window.__lumencarta?.controller
      ?.selected()
      .map((e) => e.id)
      .sort(),
  );
const elements = (page: Page) =>
  page.evaluate(
    () =>
      Object.fromEntries(
        (
          window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements ??
          []
        ).map((e) => [e.id, e]),
      ) as unknown as Record<
        string,
        { x: number; y: number; points: { x: number; y: number }[] } | undefined
      >,
  );
const steps = (page: Page) =>
  page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoSteps ?? []);

async function click(page: Page, x: number, y: number, shift = false) {
  const p = await mapPoint(page, x, y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up('Shift');
}

async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  const a = await mapPoint(page, ...from);
  const b = await mapPoint(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

test('a selection box and Shift take elements of every kind', async ({ page }) => {
  await scene(page);
  await drag(page, [9.2, 0.4], [14.8, 8.8]);
  // The door comes with its room; the box starts and ends on empty ground.
  expect(await selection(page)).toEqual(['path', 'room', 'wall']);
  await expect(page.getByTestId('selection-summary')).toHaveText('1 room, 1 wall, 1 path');
  await click(page, 6, 2, true);
  expect(await selection(page)).toEqual(['a', 'path', 'room', 'wall']);
  await click(page, 11.5, 6, true);
  expect(await selection(page)).toEqual(['a', 'path', 'room']);
});

test('a mixed selection moves and is deleted in one step each', async ({ page }) => {
  await scene(page);
  const before = await elements(page);
  await click(page, 11, 3);
  for (const [x, y] of [
    [11.5, 6],
    [6, 2],
    [8, 8],
    [12, 1],
  ] as const)
    await click(page, x, y, true);
  expect(await selection(page)).toEqual(['a', 'door', 'light', 'room', 'wall']);
  const count = (await steps(page)).length;
  await drag(page, [11, 3], [12, 4]);
  const after = await elements(page);
  expect(after['a']?.x).toBe((before['a']?.x ?? 0) + 256);
  expect(after['light']?.y).toBe((before['light']?.y ?? 0) + 256);
  expect(after['wall']?.points[0]).toEqual({ x: 11 * 256, y: 7 * 256 });
  expect(after['door']).toEqual(before['door']); // anchored in the room's wall
  expect((await steps(page)).slice(count)).toEqual(['Move elements']);
  await page.keyboard.press('Delete');
  expect(Object.keys(await elements(page)).sort()).toEqual(['b', 'c', 'path']);
  expect((await steps(page)).slice(count)).toEqual(['Move elements', 'Delete']);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await elements(page)).toEqual(before);
});

test('aligns to the element clicked first, or to the outer edges after a box', async ({ page }) => {
  await scene(page);
  await click(page, 6, 2);
  await expect(page.getByTestId('align-tools')).toBeHidden();
  await click(page, 7, 5, true);
  await click(page, 5, 7, true);
  await page.getByTestId('align-left').click();
  // Left edge of the first crate: 5.5 cells; the turned table is one cell wide.
  let e = await elements(page);
  expect([e['a'], e['b'], e['c']].map((o) => Math.round(o?.x ?? 0) / 256)).toEqual([6, 6, 6]);
  await page.keyboard.press('Control+z');
  // With a box: the left edge of the leftmost crate, 4.5 cells.
  await page.keyboard.press('Escape');
  await drag(page, [4.2, 1.2], [7.8, 7.8]);
  expect(await selection(page)).toEqual(['a', 'b', 'c']);
  await page.getByTestId('align-left').click();
  e = await elements(page);
  expect([e['a'], e['b'], e['c']].map((o) => Math.round(o?.x ?? 0) / 256)).toEqual([5, 5, 5]);
  await page.getByTestId('distribute-vertical').click();
  e = await elements(page);
  // Tops and bottoms: 1.5 to 7.5; sizes 1 + 2 + 1, two gaps of 1 cell: the table's centre at 4.5.
  expect([e['a'], e['b'], e['c']].map((o) => Math.round(o?.y ?? 0) / 256)).toEqual([2, 4.5, 7]);
});

test('changes several elements of one kind in one step', async ({ page }) => {
  await scene(page);
  await dispatch(page, 'wall.draw', {
    id: 'wall2',
    points: [
      { x: 4, y: 9 },
      { x: 7, y: 9 },
    ],
  });
  await click(page, 11.5, 6);
  await click(page, 5.5, 9, true);
  await expect(page.getByTestId('selection-panel')).toContainText('2 walls');
  const count = (await steps(page)).length;
  await page.getByLabel('Wall shadow').uncheck();
  const e = (await elements(page)) as Record<string, unknown>;
  expect(e['wall']).toMatchObject({ wallShadow: 'none' });
  expect(e['wall2']).toMatchObject({ wallShadow: 'none' });
  expect((await steps(page)).slice(count)).toEqual(['Change wall']);
});
