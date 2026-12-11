import { expect, test, type Page } from '@playwright/test';
import { canvasImage, dispatch, expectPanelScreenshot, menu, openEditor, settled } from './scenes';

// Phase 13 (P13-07): the mood brush tool and the Look panel.

const paints = (page: Page) =>
  page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements
        .filter((e) => e.kind === 'paint')
        .map((e) => ({ id: e.id, mode: (e as unknown as { mode: string }).mode })) ?? [],
  );

async function strokeAcross(page: Page, y: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + 300, box.y + y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + 300 + i * 40, box.y + y);
}

test('mood brush: a mouse stroke is one undo step and matches its preview; erase removes it', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 4, y: 4, width: 14, height: 8 },
  });
  await page.keyboard.press('k');
  await expect(page.getByTestId('mood-panel')).toBeVisible();
  await strokeAcross(page, 300);
  const during = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps.length,
  );
  await settled(page);
  const preview = await canvasImage(page);
  await page.mouse.up();
  await settled(page);
  const after = await canvasImage(page);
  expect(during).toBe(1); // only the room
  expect(after.equals(preview)).toBe(true); // the command gives exactly the preview
  expect(await paints(page)).toEqual([{ id: expect.any(String) as unknown, mode: 'darken' }]);
  // Another mode makes its own paint; erasing over everything removes both.
  await page.getByTestId('mood-tint').click();
  await strokeAcross(page, 340);
  await page.mouse.up();
  expect((await paints(page)).map((p) => p.mode)).toEqual(['darken', 'tint']);
  await page.getByTestId('mood-erase').check();
  // Full strength and a hard edge erase completely (at 50 % erasing halves the paint).
  const panel = page.getByTestId('mood-panel');
  for (const [label, value] of [
    ['Size', '8'],
    ['Softness', '0'],
    ['Strength', '1'],
    ['Fray', '0'],
  ] as const) {
    const input = panel.getByText(label).locator('input');
    await input.fill(value);
    await input.dispatchEvent('input');
  }
  await strokeAcross(page, 320);
  await page.mouse.up();
  expect(await paints(page)).toEqual([]);
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps).toEqual(['Add room', 'Paint mood', 'Paint mood', 'Paint mood']);
  await expectPanelScreenshot(page.getByTestId('mood-panel'), 'mood-tool.png');
});

test('Look panel: a preset and a slider are one undo step each', async ({ page }) => {
  await openEditor(page);
  await menu(page, 'map.look');
  await page.getByTestId('look-gloom').click();
  await expect(page.getByTestId('look-gloom')).toHaveClass(/active/);
  await page.getByTestId('look-vignette').fill('0.2');
  await page.getByTestId('look-vignette').dispatchEvent('change');
  const state = await page.evaluate(() => {
    const doc = window.__lumencarta?.controller?.session.document;
    return { look: doc?.state.look, steps: doc?.history.undoSteps };
  });
  expect(state.steps).toEqual(['Change look', 'Change look']);
  expect(state.look).toMatchObject({ vignette: { strength: 0.2 } });
  expect(state.look?.preset).toBeUndefined(); // changed values: no longer the preset
  await expect(page.getByTestId('look-gloom')).not.toHaveClass(/active/);
  await page.getByTestId('look-none').click();
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.session.document.state.look),
  ).toBeUndefined();
  await page.getByTestId('look-gloom').click();
  await expectPanelScreenshot(page.getByTestId('look-panel'), 'look-panel.png');
});
