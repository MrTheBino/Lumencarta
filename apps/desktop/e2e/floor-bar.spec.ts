import { expect, test, type Page } from '@playwright/test';
import { openEditor, settled } from './scenes';

// Phase 12 (P12-05): the floor list in the layer bar, Page Up / Page Down, and the opening and
// stairs tools.

const floorNames = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors ?? []).map((f) => f.name),
  );
const activeFloor = (page: Page) =>
  page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const id = c?.activeLayer()?.floorId;
    return c?.session.document.state.floors.find((f) => f.id === id)?.name;
  });

test('floors are added above and below, switched, renamed, reordered and removed', async ({
  page,
}) => {
  await openEditor(page);
  const bar = page.getByTestId('floor-bar');
  await bar.getByTestId('floor-add-above').click();
  expect(await floorNames(page)).toEqual(['Ground floor', 'Floor 2']);
  expect(await activeFloor(page)).toBe('Floor 2'); // the new floor is active
  await page.getByTestId('floor-bar').getByTestId('floor-name').last().click(); // Ground floor
  await bar.getByTestId('floor-add-below').click();
  expect(await floorNames(page)).toEqual(['Floor 3', 'Ground floor', 'Floor 2']);
  expect(await activeFloor(page)).toBe('Floor 3');
  // Top floor first in the list.
  expect(
    (await bar.getByTestId('floor-name').allTextContents()).map((t) =>
      t.replace(/\d+ layers?$/, '').trim(),
    ),
  ).toEqual(['Floor 2', 'Ground floor', 'Floor 3']);

  // Page Up / Page Down go one floor up or down and stop at the ends.
  await page.locator('canvas').click({ position: { x: 5, y: 5 } }); // focus the map
  await page.keyboard.press('PageUp');
  expect(await activeFloor(page)).toBe('Ground floor');
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageUp');
  expect(await activeFloor(page)).toBe('Floor 2');
  await page.keyboard.press('PageDown');
  expect(await activeFloor(page)).toBe('Ground floor');

  await bar.getByTestId('floor-name').first().dblclick();
  const input = bar.getByTestId('floor-name-input');
  await input.fill('Tower top');
  await input.press('Enter');
  expect(await floorNames(page)).toEqual(['Floor 3', 'Ground floor', 'Tower top']);

  // Drag the cellar (bottom row) to the top.
  const rows = bar.getByTestId('floor-row');
  await rows.nth(2).dragTo(rows.nth(0));
  expect(await floorNames(page)).toEqual(['Ground floor', 'Tower top', 'Floor 3']);

  await bar.getByTestId('floor-name').filter({ hasText: 'Tower top' }).click();
  await bar.getByTestId('floor-remove').click();
  expect(await floorNames(page)).toEqual(['Ground floor', 'Floor 3']);
  await page.keyboard.press('Control+z');
  expect(await floorNames(page)).toEqual(['Ground floor', 'Tower top', 'Floor 3']);
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps).toEqual(['Add floor', 'Add floor', 'Rename floor', 'Move floor']);
});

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

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

const elements = (page: Page, kind: string) =>
  page.evaluate(
    (k) =>
      (window.__lumencarta?.controller?.session.document.state.floors ?? []).flatMap((f) =>
        f.layers.flatMap((l) =>
          l.elements.filter((e) => e.kind === k).map((e) => ({ ...e, floor: f.name })),
        ),
      ),
    kind,
  );

test('the stairs tool adds stairs to the floor above; the opening tool cuts and closes', async ({
  page,
}) => {
  await openEditor(page);
  await page.keyboard.press('s'); // snap to the grid
  // With one floor there is nowhere to lead: dragging adds nothing.
  await page.keyboard.press('u');
  await expect(page.getByTestId('connection-up')).toBeDisabled();
  await expect(page.getByTestId('connection-down')).toBeDisabled();
  await drag(page, [2, 2], [3, 4]);
  expect(await elements(page, 'connection')).toEqual([]);

  await page.getByTestId('floor-add-above').click(); // the upper floor is active now
  await page.getByTestId('floor-name').last().click(); // back to the ground floor
  await expect(page.getByTestId('connection-up')).toHaveClass(/active/);
  await expect(page.getByTestId('connection-down')).toBeDisabled();
  await page.getByTestId('connection-ladder').click();
  await drag(page, [2, 2], [3, 4]);
  const [ladder] = await elements(page, 'connection');
  const upper = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.state.floors[1]?.id,
  );
  expect(ladder).toMatchObject({
    type: 'ladder',
    x: 512,
    y: 512,
    width: 256,
    height: 512,
    toFloor: upper,
    texture: null,
    floor: 'Ground floor',
  });

  // On the upper floor: cut a stairwell, then close half of it again.
  await page.keyboard.press('PageUp');
  await page.keyboard.press('h');
  await drag(page, [2, 2], [4, 4]);
  let [opening] = (await elements(page, 'opening')) as unknown as {
    floor: string;
    polygons: unknown[];
  }[];
  expect(opening?.floor).toBe('Floor 2');
  await page.getByTestId('opening-close').check();
  await drag(page, [3, 1], [5, 5]);
  [opening] = (await elements(page, 'opening')) as unknown as {
    floor: string;
    polygons: { outer: { x: number }[] }[];
  }[];
  const xs = (opening?.polygons as { outer: { x: number }[] }[])[0]?.outer.map((p) => p.x) ?? [];
  expect(Math.max(...xs)).toBe(768); // only cells 2–3 stay open
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.slice(-3)).toEqual(['Add stairs', 'Cut opening into floor', 'Close opening']);
  await settled(page);
});

test('the floor bar shows the floors top first with the active one', async ({ page }) => {
  await openEditor(page);
  const bar = page.getByTestId('layer-bar');
  await bar.getByTestId('floor-add-above').click();
  await bar.getByTestId('floor-add-above').click();
  await bar.getByTestId('floor-name').nth(1).click(); // the middle floor
  await expect(bar).toHaveScreenshot('floor-bar.png', { stylePath: './e2e/panel-screenshot.css' });
});
