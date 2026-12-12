import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, mapPoint, openEditor, settled } from './scenes';

const ICE = [
  { at: 0, color: '0d2436' },
  { at: 0.5, color: '5d9cc0' },
  { at: 1, color: 'f2fbff' },
];
const RUST = [
  { at: 0, color: '1c0f0a' },
  { at: 0.45, color: '7a3515' },
  { at: 0.75, color: 'b8682a' },
  { at: 1, color: 'e8b070' },
];

async function map(page: Page, widthCells: number, heightCells: number): Promise<void> {
  await openEditor(page, '&colorpack');
  await page.evaluate(
    (size) => {
      const c = window.__lumencarta?.controller;
      c?.session.dispatch({ type: 'map.setProperties', params: size });
      c?.fit();
    },
    { widthCells, heightCells },
  );
}

/** A cushion (colourable) and a box, a wall, a path, a floor and terrain, all in one colour. */
async function scene(page: Page, y: number, color: object | null): Promise<void> {
  const object = (name: string, x: number) =>
    dispatch(page, 'asset.place', {
      id: `${name}-${String(y)}`,
      pack: 'color001',
      path: `textures/objects/${name}_1x1.png`,
      x: x * 256,
      y: (y + 1) * 256,
      scale: 1.5,
      ...color,
    });
  await object('cushion', 1.25);
  await object('box', 3.25);
  await dispatch(page, 'wall.draw', {
    points: [
      { x: 5, y },
      { x: 5, y: y + 2 },
    ],
    color,
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 6.25, y },
      { x: 6.25, y: y + 2 },
    ],
    width: 1.2,
    texture: { builtin: 'path-cobble' },
    color,
  });
  await dispatch(page, 'pattern.add', {
    shape: { type: 'rectangle', x: 7.5, y, width: 2, height: 2 },
    texture: { builtin: 'floor-wood' },
    color,
  });
}

test('gradients on objects, a wall, a path and a floor', async ({ page }) => {
  await map(page, 10, 7);
  await scene(page, 0.25, null);
  await scene(page, 2.5, { gradient: ICE });
  await scene(page, 4.75, { gradient: RUST });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.toggleGrid();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('gradients.png');
});

test('a gradient is chosen, edited, saved, and kept in the settings', async ({ page }) => {
  await map(page, 10, 7);
  await scene(page, 2.5, null);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setTool('select');
  });
  const at = await mapPoint(page, 3.25, 3.5);
  await page.mouse.click(at.x, at.y);
  const panel = page.getByTestId('selection-panel');
  const box = () =>
    page.evaluate(() => {
      const c = window.__lumencarta?.controller;
      const e = c?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (x) => x.id === 'box-2.5',
      );
      return {
        tint: e?.['tint'],
        gradient: e?.['gradient'] as { at: number; color: string }[] | undefined,
        steps: c?.session.document.history.undoSteps.length ?? 0,
      };
    });
  await panel.getByTestId('asset-colors').locator('summary').first().click();
  await panel.getByTestId('asset-colors-gradient-add').click();
  expect((await box()).gradient).toEqual(RUST);
  const g = 'asset-colors-gradient';
  await panel.getByTestId(`${g}-list`).selectOption('b:Ice');
  expect((await box()).gradient).toEqual(ICE);
  await settled(page);
  await expectPanelScreenshot(panel.getByTestId('asset-colors'), 'gradient-fields.png');

  // Dragging a stop is one step, sent when it is let go.
  const before = (await box()).steps;
  const bar = await panel.getByTestId(`${g}-bar`).boundingBox();
  const middle = await panel.getByTestId(`${g}-stop`).nth(1).boundingBox();
  if (!bar || !middle) throw new Error('no gradient bar');
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height - 3);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * 0.6, middle.y + 10, { steps: 4 });
  expect((await box()).steps).toBe(before);
  await page.mouse.up();
  await page.mouse.move(bar.x + bar.width * 0.9, middle.y + 60);
  const dragged = await box();
  expect(dragged.steps).toBe(before + 1);
  expect(Math.abs((dragged.gradient?.[1]?.at ?? 0) - 0.7)).toBeLessThan(0.11);

  // A click on the bar adds a colour there; its colour and place can be set; Remove takes it away.
  await page.mouse.click(bar.x + bar.width * 0.25, bar.y + 3);
  expect((await box()).gradient).toHaveLength(4);
  await panel.getByTestId(`${g}-at`).fill('20');
  await panel.getByTestId(`${g}-at`).press('Tab');
  await panel.getByTestId(`${g}-color`).fill('#ff0000');
  expect((await box()).gradient?.[1]).toEqual({ at: 0.2, color: 'ff0000' });
  await panel.getByTestId(`${g}-stop`).nth(1).press('ArrowRight');
  expect((await box()).gradient?.[1]?.at).toBe(0.21);

  // Saved: it is in the list, in the settings, and after a restart.
  await panel.getByTestId(g).getByText('Save, import, export').click();
  await panel.getByTestId(`${g}-name`).fill('My ice');
  await panel.getByTestId(`${g}-save`).click();
  await expect(panel.getByTestId(`${g}-list`)).toHaveValue('s:My ice');
  await panel.getByTestId(`${g}-remove`).click();
  expect((await box()).gradient).toHaveLength(3);
  await expect(panel.getByTestId(`${g}-list`)).toHaveValue('');
  await openEditor(page, '&colorpack');
  const kept = await page.evaluate(() =>
    window.__lumencarta?.ui?.settings.gradients.map((s) => [s.name, s.stops.length]),
  );
  expect(kept).toEqual([['My ice', 4]]);
});

test('a tint and a gradient replace each other', async ({ page }) => {
  await map(page, 10, 7);
  await scene(page, 2.5, null);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.setTool('select');
    c?.select(['box-2.5']);
  });
  const fields = page.getByTestId('selection-panel').getByTestId('asset-colors');
  await fields.locator('summary').first().click();
  await fields.getByTestId('asset-colors-tint').fill('#4080c0');
  await fields.getByTestId('asset-colors-gradient-add').click();
  const look = () =>
    page.evaluate(() => {
      const e = window.__lumencarta?.controller?.selected()[0];
      return { tint: e?.['tint'], gradient: e?.['gradient'] !== undefined };
    });
  expect(await look()).toEqual({ tint: null, gradient: true });
  await fields.getByTestId('asset-colors-gradient-none').click();
  expect(await look()).toEqual({ tint: null, gradient: false });
});
