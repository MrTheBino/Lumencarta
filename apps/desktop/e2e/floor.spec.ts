import { expect, test } from '@playwright/test';
import { chooseTexture, dispatch, openEditor, settled } from './scenes';

test('floor tool: paint a floor inside hand-drawn walls, erase part of it, retexture it', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 10, heightCells: 7 },
    }),
  );
  // Walls drawn by hand: an L-shaped closed wall.
  await dispatch(page, 'wall.draw', {
    closed: true,
    points: [
      { x: 4, y: 1 },
      { x: 9, y: 1 },
      { x: 9, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 4 },
      { x: 4, y: 4 },
    ],
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.getByTestId('tool-floor').click();
  await page.getByTestId('shape-polygon').click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const at = (cx: number, cy: number) =>
    page.evaluate(
      ([x, y]) =>
        window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
      [cx, cy] as const,
    );
  // Click the same outline as the walls, then the first point again to close it.
  for (const [x, y] of [
    [4, 1],
    [9, 1],
    [9, 6],
    [6, 6],
    [6, 4],
    [4, 4],
    [4, 1],
  ] as const) {
    const p = await at(x, y);
    await page.mouse.click(box.x + p.x, box.y + p.y);
  }
  // Erase a 1 × 1 square in the corner.
  await page.getByTestId('floor-erase').check();
  await page.getByTestId('shape-rectangle').click();
  const a = await at(8, 5);
  const b = await at(9, 6);
  await page.mouse.move(box.x + a.x, box.y + a.y);
  await page.mouse.down();
  await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 3 });
  await page.mouse.up();
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('floor-painted.png');
  // Select the floor and give it another texture.
  await page.getByTestId('tool-select').click();
  const inside = await at(7.5, 2.5);
  await page.mouse.click(box.x + inside.x, box.y + inside.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Floor');
  await chooseTexture(page, 'pattern-texture', 'b:floor-flagstone');
  const result = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    return {
      steps: c?.session.document.history.undoSteps,
      floor: c?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (e) => e.kind === 'pattern',
      ),
    };
  });
  expect(result.steps?.slice(-3)).toEqual(['Paint floor', 'Erase floor', 'Change floor']);
  expect(result.floor).toMatchObject({ texture: { builtin: 'floor-flagstone' } });
});
