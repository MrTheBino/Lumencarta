import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 15 (ADR-0024): roofs – hip roofs for any outline, gable roofs for rectangles.

async function mapCommand(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

const L_SHAPE = {
  type: 'polygon',
  points: [
    { x: 2, y: 2 },
    { x: 11, y: 2 },
    { x: 11, y: 6 },
    { x: 6, y: 6 },
    { x: 6, y: 11 },
    { x: 2, y: 11 },
  ],
};

/** A village corner on grass: an L-shaped house with a hip roof, a hall with a gable roof, a tower. */
async function village(page: Page): Promise<void> {
  await dispatch(page, 'terrain.fill', {
    slot: 2,
    shape: { type: 'rectangle', x: 0, y: 0, width: 30, height: 20 },
  });
  await dispatch(page, 'room.add', { id: 'house', shape: L_SHAPE });
  await dispatch(page, 'roof.add', { id: 'house-roof', shape: L_SHAPE });
  const hall = { type: 'rectangle', x: 14, y: 3, width: 10, height: 5 };
  await dispatch(page, 'room.add', { id: 'hall', shape: hall });
  await dispatch(page, 'roof.add', {
    id: 'hall-roof',
    shape: hall,
    form: 'gable',
    style: { builtin: 'roof-slate' },
  });
  const tower = { type: 'ellipse', cx: 19, cy: 14, rx: 3, ry: 3 };
  await dispatch(page, 'room.add', { id: 'tower', shape: tower });
  await dispatch(page, 'roof.add', {
    id: 'tower-roof',
    shape: tower,
    style: { builtin: 'roof-thatch' },
    pitch: 50,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
}

test('roofs: a hip roof over an L, a gable roof over a hall, a round tower', async ({ page }) => {
  await openEditor(page);
  await village(page);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs.png');
});

test('roofs in moonlight: their slopes lit by the moon, their shadows on the ground', async ({
  page,
}) => {
  await openEditor(page);
  await village(page);
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs-moon.png');
});

const at = async (page: Page, cx: number, cy: number) => {
  const box = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(
    ([x, y]) =>
      window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
    [cx, cy] as const,
  );
  return { x: (box?.x ?? 0) + p.x, y: (box?.y ?? 0) + p.y };
};
const roofOf = (page: Page) =>
  page.evaluate(() =>
    window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
      (e) => e.kind === 'roof',
    ),
  );

test('roof tool (Q): drag a rectangle for a hip roof; select it, make it a gable roof; outlines only', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 12, y: 7, width: 8, height: 5 },
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.locator('canvas').click({ position: { x: 5, y: 5 } }); // focus the map
  await page.keyboard.press('q');
  await expect(page.getByTestId('roof-form')).toBeVisible();
  const from = await at(page, 12, 7);
  const to = await at(page, 20, 12);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  expect(await roofOf(page)).toMatchObject({ kind: 'roof', form: 'hip', pitch: 35 });
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoLabel),
  ).toBe('Add roof');
  // The select tool picks the roof (it lies above the room) and its panel changes it.
  await page.keyboard.press('e');
  const mid = await at(page, 16, 9.5);
  await page.mouse.click(mid.x, mid.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Roof');
  await page.getByTestId('roof-panel-form').selectOption('gable');
  expect(await roofOf(page)).toMatchObject({ form: 'gable' });
  // Outlines only: a click inside reaches the room again.
  await page.getByTestId('show-roofs').uncheck();
  const empty = await at(page, 26, 17);
  await page.mouse.click(empty.x, empty.y);
  await page.mouse.click(mid.x, mid.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Room');
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs-outline.png');
});
