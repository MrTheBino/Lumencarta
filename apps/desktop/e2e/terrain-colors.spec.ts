import { expect, test, type Page } from '@playwright/test';
import type { SurfaceColor } from '@lumencarta/core';
import { faintTerrain } from '@lumencarta/ddpack/testing';
import { recolorOf, recolorPixels } from '../../../packages/render/src/recolor';
import { dispatch, expectPanelScreenshot, openEditor, settled } from './scenes';

const faint = { pack: 'color001', path: 'textures/terrain/faint.png' };

async function smallMap(page: Page, cells: number): Promise<void> {
  await openEditor(page, '&colorpack');
  await page.evaluate((n) => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: n, heightCells: n },
    });
    c?.fit();
  }, cells);
}

/** The first 64 × 64 pixels of the exported map, at 256 pixels per cell. */
async function firstTile(page: Page): Promise<number[]> {
  await settled(page);
  return page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } };
    await c.exportMap({
      path: 'a.png',
      format: 'png',
      pixelsPerGrid: 256,
      grid: false,
      floorId: null,
    });
    const { rgba, width } = sink.last;
    const out: number[] = [];
    for (let y = 0; y < 64; y++) out.push(...rgba.slice(y * width * 4, (y * width + 64) * 4));
    return out;
  });
}

/** Largest difference of the colours (not alpha) to the expected pixels. */
function worst(got: readonly number[], expected: ArrayLike<number>): number {
  let most = 0;
  for (let i = 0; i < expected.length; i++)
    if (i % 4 !== 3) most = Math.max(most, Math.abs((got[i] ?? 0) - (expected[i] ?? 0)));
  return most;
}

test('see-through terrain keeps its exact colours, also where alpha is 0', async ({ page }) => {
  await smallMap(page, 2);
  await dispatch(page, 'terrain.setSlot', { slot: 1, texture: faint });
  expect(worst(await firstTile(page), faintTerrain())).toBeLessThanOrEqual(1);
});

const COLORS: Record<string, SurfaceColor> = {
  hue: { adjust: { hue: -50, saturation: 0.3 } },
  'tint over the colours': { tint: 'c08040' },
  'tint that replaces them': { tint: '4080c0', tintMode: 'recolor', adjust: { contrast: 0.4 } },
};
for (const [name, color] of Object.entries(COLORS))
  test(`a coloured slot equals recolorPixels on the stored colours: ${name}`, async ({ page }) => {
    await smallMap(page, 2);
    await dispatch(page, 'terrain.setSlot', { slot: 1, texture: faint, color });
    const expected = new Uint8ClampedArray(faintTerrain());
    const recolor = recolorOf(color, 'multiply');
    if (!recolor) throw new Error('no colour');
    recolorPixels(expected, recolor, undefined, true);
    expect(worst(await firstTile(page), expected)).toBeLessThanOrEqual(1);
    // Undo shows the texture as it was.
    await page.evaluate(() => {
      window.__lumencarta?.controller?.undo();
    });
    await dispatch(page, 'terrain.setSlot', { slot: 1, texture: faint });
    expect(worst(await firstTile(page), faintTerrain())).toBeLessThanOrEqual(1);
  });

test('terrain with two coloured slots, and their colours in the panel', async ({ page }) => {
  await smallMap(page, 10);
  const fill = (slot: number, x: number, y: number) =>
    dispatch(page, 'terrain.fill', {
      slot,
      shape: { type: 'rectangle', x, y, width: 4, height: 4 },
      softEdge: 0.5,
    });
  // Left as the textures are, right grass turned brown and rock tinted red.
  await fill(2, 0.5, 0.5);
  await fill(4, 0.5, 5.5);
  await dispatch(page, 'terrain.setSlot', { slot: 6, color: { adjust: { hue: -50 } } });
  await dispatch(page, 'terrain.setSlot', { slot: 8, color: { tint: 'e07060' } });
  await fill(6, 5.5, 0.5);
  await fill(8, 5.5, 5.5);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.toggleGrid();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('terrain-colors.png');

  await page.getByTestId('tool-terrain').click();
  await page.getByTestId('terrain-slot-6').click();
  const panel = page.getByTestId('terrain-panel');
  await expect(panel.getByTestId('terrain-color-hue')).toHaveValue('-50');
  await expectPanelScreenshot(panel, 'terrain-panel-colors.png');
  await panel.getByTestId('terrain-color-saturation').fill('-0.5');
  const colors = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const terrain = c?.session.document.state.floors[0]?.layers[0]?.elements[0];
    return { colors: terrain?.['colors'], label: c?.session.document.history.undoLabel };
  });
  expect(colors).toEqual({
    colors: { '6': { adjust: { hue: -50, saturation: -0.5 } }, '8': { tint: 'e07060' } },
    label: 'Set terrain texture',
  });
  await panel.getByTestId('terrain-color-reset').click();
  await expect(panel.getByTestId('terrain-color-reset')).toBeHidden(); // folded again
});
