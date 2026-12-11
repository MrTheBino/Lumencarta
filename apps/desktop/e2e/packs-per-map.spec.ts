import { expect, test, type Page } from '@playwright/test';
import {
  chooseTexture,
  dispatch,
  expectPanelScreenshot,
  menu,
  openEditor,
  settled,
} from './scenes';

// Phase 10: UI-3 packs per map, UI-4 patterns as room floors, UI-5 room tool with a pattern fill.

const state = (page: Page) =>
  page.evaluate(() => window.__lumencarta?.controller?.session.document.state);
const MARBLE = 'p:lcpat001:textures/patterns/normal/marble_white.png';

test('the map chooses its packs in the Packs panel; switched off packs leave the browser', async ({
  page,
}) => {
  await openEditor(page, '&patternpack');
  await expect(page.getByTestId('asset-count')).toContainText('4 assets'); // 3 mini + 1 urn
  await menu(page, 'panel.packs');
  const panel = page.getByTestId('packs-panel');
  await expect(panel.getByTestId('packs-summary')).toContainText('This map uses 2 of 2 packs');
  const rows = panel.getByTestId('pack-row');
  await rows.filter({ hasText: 'Pattern Pack' }).getByTestId('pack-used').uncheck();
  expect((await state(page))?.packs).toEqual(['mini0001']);
  await expect(panel.getByTestId('packs-summary')).toContainText('This map uses 1 of 2 packs');
  await expect(page.getByTestId('asset-count')).toContainText('3 assets');
  // Undo brings the pack back without a restart.
  await page.evaluate(() => window.__lumencarta?.controller?.undo());
  await expect(page.getByTestId('asset-count')).toContainText('4 assets');
  expect(await state(page)).not.toHaveProperty('packs');

  // An object of a pack that gets switched off: a notice with "Switch on".
  await dispatch(page, 'asset.place', {
    pack: 'lcpat001',
    path: 'textures/objects/urn_1x1.png',
    x: 512,
    y: 512,
  });
  await panel.getByTestId('packs-none').click();
  await expect(page.getByTestId('asset-count')).toContainText('This map uses no packs');
  const off = panel.getByTestId('packs-off');
  await expect(off).toContainText('1 element(s) use Pattern Pack: switched off for this map.');
  await off.getByRole('button', { name: 'Switch on' }).click();
  expect((await state(page))?.packs).toEqual(['lcpat001']);
  await expect(panel.getByTestId('packs-off')).toBeHidden();

  // A new map starts with the packs of the map before.
  await page.evaluate(() => window.__lumencarta?.controller?.session.createMap({}, true));
  expect((await state(page))?.packs).toEqual(['lcpat001']);
  await expect(page.getByTestId('asset-count')).toContainText('1 assets');
});

test('a room floor can be a pack pattern; the room tool can lay a pattern over new rooms', async ({
  page,
}) => {
  await openEditor(page, '&patternpack');
  await page.getByTestId('tool-room').click();
  await chooseTexture(page, 'floor-style', MARBLE); // UI-4
  await chooseTexture(page, 'room-fill', 'p:lcpat001:textures/patterns/normal/moss_green.png'); // UI-5
  const box = await page.locator('canvas').boundingBox();
  const a = await page.evaluate(() =>
    window.__lumencarta?.controller?.toScreen({ x: 512, y: 512 }),
  );
  if (!box || !a) throw new Error('no canvas');
  await page.mouse.move(box.x + a.x, box.y + a.y);
  await page.mouse.down();
  await page.mouse.move(box.x + a.x + 120, box.y + a.y + 90, { steps: 4 });
  await page.mouse.up();
  await settled(page);
  const elements = (await state(page))?.floors[0]?.layers[0]?.elements ?? [];
  expect(elements.map((e) => e.kind)).toEqual(['room', 'pattern']);
  expect(elements[0]).toMatchObject({
    floor: { pack: 'lcpat001', path: 'textures/patterns/normal/marble_white.png' },
  });
  expect(elements[1]).toMatchObject({
    texture: { pack: 'lcpat001', path: 'textures/patterns/normal/moss_green.png' },
  });
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(history).toEqual(['Add room with floor pattern']);
  await page.evaluate(() => window.__lumencarta?.controller?.undo());
  expect((await state(page))?.floors[0]?.layers[0]?.elements).toEqual([]);
});

test('the Packs panel with the packs of the map', async ({ page }) => {
  await openEditor(page, '&patternpack');
  await dispatch(page, 'asset.place', {
    pack: 'lcpat001',
    path: 'textures/objects/urn_1x1.png',
    x: 512,
    y: 512,
  });
  await page.evaluate(() => window.__lumencarta?.controller?.choosePacks(['mini0001']));
  await menu(page, 'panel.packs');
  const panel = page.getByTestId('packs-panel');
  await expect(panel.getByTestId('packs-off')).toBeVisible();
  await expectPanelScreenshot(panel, 'packs-panel.png');
});

test('rooms with a pattern floor and with a pattern fill', async ({ page }) => {
  await openEditor(page, '&patternpack');
  const marble = { pack: 'lcpat001', path: 'textures/patterns/normal/marble_white.png' };
  const moss = { pack: 'lcpat001', path: 'textures/patterns/normal/moss_green.png' };
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 5, height: 4 },
    floor: marble,
  });
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 9, y: 2, width: 5, height: 4 },
  });
  await dispatch(page, 'pattern.add', {
    shape: { type: 'rectangle', x: 9, y: 2, width: 5, height: 4 },
    texture: moss,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('room-pattern-floors.png');
});

test('walls without a wall definition can be chosen, their end caps not (UI-6)', async ({
  page,
}) => {
  await openEditor(page, '&wallpack');
  await page.getByTestId('tool-room').click();
  await page.getByTestId('wall-style').click();
  const keys = await page
    .getByTestId('texture-picker')
    .getByTestId('texture-option')
    .evaluateAll((tiles) => tiles.map((t) => t.getAttribute('data-key')));
  expect(keys).toContain('p:lcwal001:textures/walls/Hedge_A.png');
  expect(keys.filter((k) => k?.includes('_end'))).toEqual([]);
  await page.keyboard.press('Escape');
  // Escape closes the picker only; the room tool stays (it used to switch the tool too).
  await expect(page.getByTestId('texture-picker')).toBeHidden();
  await expect(page.getByTestId('tool-room')).toHaveClass(/active/);
  await chooseTexture(page, 'wall-style', 'p:lcwal001:textures/walls/Hedge_A.png');
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 3, height: 3 },
    wall: { pack: 'lcwal001', path: 'textures/walls/Hedge_A.png' },
  });
  expect((await state(page))?.floors[0]?.layers[0]?.elements[0]).toMatchObject({
    wall: { pack: 'lcwal001', path: 'textures/walls/Hedge_A.png' },
  });
});

test('cutting a room with a pattern fill cuts the fill too, in one undo step (P11-06)', async ({
  page,
}) => {
  await openEditor(page, '&patternpack');
  const moss = { pack: 'lcpat001', path: 'textures/patterns/normal/moss_green.png' };
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
  });
  await dispatch(page, 'pattern.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 },
    texture: moss,
  });
  await page.getByTestId('tool-subtract').click();
  const box = await page.locator('canvas').boundingBox();
  const corner = async (x: number, y: number) => {
    const p = await page.evaluate(
      ([wx, wy]) => window.__lumencarta?.controller?.toScreen({ x: wx, y: wy }),
      [x * 256, y * 256] as const,
    );
    if (!p || !box) throw new Error('no canvas');
    return { x: box.x + p.x, y: box.y + p.y };
  };
  const a = await corner(5, 1);
  const b = await corner(9, 7);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  const area = (kind: string) =>
    page.evaluate((k) => {
      const e =
        window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
          (x) => x.kind === k,
        ) as { polygons: { outer: { x: number }[] }[] } | undefined;
      return Math.max(...(e?.polygons[0]?.outer.map((p) => p.x) ?? [0])) / 256;
    }, kind);
  // Room and fill now both end where the cut starts (x = 5).
  expect(await area('room')).toBeCloseTo(5, 3);
  expect(await area('pattern')).toBeCloseTo(5, 3);
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.at(-1)).toBe('Cut out of rooms');
  await page.evaluate(() => window.__lumencarta?.controller?.undo());
  expect(await area('pattern')).toBeCloseTo(8, 3);
});
