import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, openEditor, settled } from './scenes';

// Phase 10, UI-2: the layer bar (add, rename, reorder, hide, lock, remove) and locks by hand.

const layers = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors[0]?.layers ?? []).map((l) => ({
      name: l.name,
      visible: l.visible,
      locked: l.locked === true,
      elements: l.elements.length,
    })),
  );

const names = async (page: Page) =>
  page.getByTestId('layer-row').getByTestId('layer-name').allTextContents();

test('layers are added, renamed, reordered, hidden and removed from the layer bar', async ({
  page,
}) => {
  await openEditor(page);
  const bar = page.getByTestId('layer-bar');
  await bar.getByTestId('layer-add').click();
  expect((await layers(page)).map((l) => l.name)).toEqual(['Main', 'Layer 2']);
  // The new layer is active and on top.
  await expect(bar.locator('li.active')).toContainText('Layer 2');

  await bar.getByTestId('layer-name').first().dblclick();
  const input = bar.getByTestId('layer-name-input');
  await input.fill('Objects');
  await input.press('Enter');
  expect((await layers(page)).map((l) => l.name)).toEqual(['Main', 'Objects']);

  // Drag "Main" (bottom row) above "Objects".
  const rows = bar.getByTestId('layer-row');
  await rows.nth(1).dragTo(rows.nth(0));
  expect((await layers(page)).map((l) => l.name)).toEqual(['Objects', 'Main']);
  expect((await names(page)).map((n) => n.replace(/\d+$/, '').trim())).toEqual(['Main', 'Objects']);

  await rows.nth(0).getByTestId('layer-visible').click();
  expect((await layers(page)).find((l) => l.name === 'Main')?.visible).toBe(false);

  await bar.getByTestId('layer-name').filter({ hasText: 'Objects' }).click();
  await bar.getByTestId('layer-remove').click();
  expect((await layers(page)).map((l) => l.name)).toEqual(['Main']);
  await expect(bar.getByTestId('layer-remove')).toBeDisabled(); // the last layer stays
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps).toEqual([
    'Add layer',
    'Rename layer',
    'Move layer',
    'Show or hide layer',
    'Remove layer',
  ]);
});

test('a locked layer cannot be changed by hand, but by commands (MCP)', async ({ page }) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
  });
  await settled(page);
  const bar = page.getByTestId('layer-bar');
  await bar.getByTestId('layer-lock').first().click();
  expect((await layers(page))[0]).toMatchObject({ name: 'Main', locked: true });
  await expect(bar.getByTestId('layer-remove')).toBeDisabled();

  // Selecting the room by hand finds nothing.
  await page.getByTestId('tool-select').click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const world = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return c ? c.toScreen({ x: 4 * 256, y: 3.5 * 256 }) : null;
  });
  if (!world) throw new Error('no controller');
  await page.mouse.click(box.x + world.x, box.y + world.y);
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.selected().map((e) => e.id)),
  ).toEqual([]);

  // Drawing a room by hand on the locked layer is refused with a message.
  await page.getByTestId('tool-room').click();
  const a = await page.evaluate(() =>
    window.__lumencarta?.controller?.toScreen({ x: 2560, y: 2560 }),
  );
  if (!a) throw new Error('no controller');
  await page.mouse.move(box.x + a.x, box.y + a.y);
  await page.mouse.down();
  await page.mouse.move(box.x + a.x + 80, box.y + a.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId('message')).toContainText('Layer "Main" is locked');
  expect((await layers(page))[0]?.elements).toBe(1);

  // A command (as from MCP) still changes it; unlocking by hand works.
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 10, y: 10, width: 2, height: 2 },
  });
  expect((await layers(page))[0]?.elements).toBe(2);
  await bar.getByTestId('layer-lock').first().click();
  expect((await layers(page))[0]?.locked).toBe(false);
});

test('the layer bar shows order, the active, a hidden and a locked layer', async ({ page }) => {
  await openEditor(page);
  const bar = page.getByTestId('layer-bar');
  await bar.getByTestId('layer-add').click();
  await bar.getByTestId('layer-add').click();
  const rows = bar.getByTestId('layer-row');
  await rows.nth(2).getByTestId('layer-lock').click(); // "Main", at the bottom
  await rows.nth(1).getByTestId('layer-visible').click(); // "Layer 2"
  await expectPanelScreenshot(bar, 'layer-bar.png', { stylePath: './e2e/panel-screenshot.css' });
});
