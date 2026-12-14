import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 20 (ADR-0029): text on the map, set by ourselves and drawn from the fonts' outlines.

async function smallMap(page: Page, widthCells: number, heightCells: number) {
  await openEditor(page);
  await page.evaluate(
    ([w, h]) =>
      window.__lumencarta?.controller?.session.dispatch({
        type: 'map.setProperties',
        params: { widthCells: w, heightCells: h },
      }),
    [widthCells, heightCells] as const,
  );
}

async function show(page: Page) {
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
}

const NOTE =
  '3. Eine Truhe mit 35 Goldstücken.\nVorsicht: Die große Tür öffnet sich nur über den Hebel.';

test('the six fonts with their bold and italic letters', async ({ page }) => {
  await smallMap(page, 15, 10);
  await dispatch(page, 'pattern.add', {
    shape: { type: 'rectangle', x: 0, y: 0, width: 15, height: 10 },
    texture: { builtin: 'floor-wood' },
  });
  const fonts = [
    ['alegreya-sans', {}, { bold: true, italic: true }],
    ['signika', {}, { bold: true }],
    ['im-fell-english', {}, { italic: true }],
    ['cinzel', {}, { bold: true }],
    ['grenze-gotisch', {}, { bold: true }],
    ['kalam', {}, { bold: true }],
  ] as const;
  for (const [i, [font, left, right]] of fonts.entries()) {
    const line = { text: 'Goblinhöhle 12', font, size: 0.8, y: 1 + i * 1.6 };
    await dispatch(page, 'text.add', { ...line, ...left, x: 3.8 });
    await dispatch(page, 'text.add', { ...line, ...right, x: 11.2 });
  }
  await show(page);
  await expect(page.locator('canvas')).toHaveScreenshot('texts-fonts.png');
});

test('boxes, broken and turned lines, see-through and unknown letters, above a dark map', async ({
  page,
}) => {
  await smallMap(page, 12, 8);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 1, y: 1, width: 10, height: 6 },
  });
  await page.evaluate(() => {
    const s = window.__lumencarta?.controller?.session;
    s?.dispatch({ type: 'map.setLighting', params: { ambient: '101018' } });
  });
  const add = (params: object) => dispatch(page, 'text.add', { size: 0.5, ...params });
  await add({ text: NOTE, x: 3.6, y: 2.5, width: 4, align: 'left', box: {}, outline: null });
  await add({
    text: NOTE,
    x: 8.6,
    y: 2.5,
    width: 4,
    align: 'right',
    color: 'f5eed9',
    outline: null,
  });
  await add({
    text: 'Alter Turm',
    x: 3,
    y: 6,
    rotation: -20,
    font: 'cinzel',
    bold: true,
    size: 0.8,
  });
  await add({
    text: '7',
    x: 6,
    y: 6,
    size: 1.2,
    font: 'cinzel',
    box: { fill: 'b03030', opacity: 0.6, border: null, padding: 0.1 },
  });
  await add({ text: 'Geheim', x: 8.3, y: 5.5, size: 0.9, font: 'kalam', opacity: 0.4 });
  await add({ text: 'aΩb', x: 10, y: 6.4, size: 0.8 });
  await show(page);
  await expect(page.locator('canvas')).toHaveScreenshot('texts-boxes.png');
});

/** Exports twice through the app; returns how far the two images differ at most in any channel. */
const exportDifference = (
  page: Page,
  first: { maxTile?: number; gmTexts?: boolean },
  second: { maxTile?: number; gmTexts?: boolean },
  undoBetween = false,
) =>
  page.evaluate(
    async ([a, b, undo]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as {
        last: { width: number; rgba: Uint8Array } | null;
      };
      const run = async (o: object) => {
        const request = { path: 'map.png', format: 'png', pixelsPerGrid: 48, grid: false } as const;
        if (!(await c.exportMap({ ...request, floorId: null, ...o })) || !sink.last)
          throw new Error('export failed');
        return sink.last;
      };
      const one = await run(a);
      if (undo) c.session.undo();
      const two = await run(b);
      if (one.width !== two.width || one.rgba.length !== two.rgba.length)
        throw new Error('sizes differ');
      return one.rgba.reduce((worst, v, i) => Math.max(worst, Math.abs(v - (two.rgba[i] ?? 0))), 0);
    },
    [first, second, undoBetween] as const,
  );

test('a text across many export tiles is the same as in one; the tiles need no seam', async ({
  page,
}) => {
  await smallMap(page, 12, 8);
  await dispatch(page, 'text.add', {
    text: 'Die Goblinhöhle\nunter dem Berg',
    x: 6,
    y: 4,
    size: 1.7,
    font: 'cinzel',
    rotation: 17,
    box: {},
  });
  await settled(page);
  expect(await exportDifference(page, {}, { maxTile: 100 })).toBeLessThanOrEqual(1);
});

test('texts for the game master stay out of exports unless asked for', async ({ page }) => {
  await smallMap(page, 6, 4);
  await dispatch(page, 'text.add', { text: 'Falle!', x: 3, y: 2, size: 1, audience: 'gm' });
  await settled(page);
  expect(await exportDifference(page, {}, { gmTexts: true })).toBeGreaterThan(50);
  // Without being asked for it, the image is that of the map without the text.
  expect(await exportDifference(page, {}, {}, true)).toBe(0);
});

test('zooming in draws the letters again, sharp, and only what is seen', async ({ page }) => {
  await smallMap(page, 30, 20);
  await dispatch(page, 'text.add', { text: 'Goblinhöhle', x: 15, y: 10, size: 4, font: 'cinzel' });
  await show(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.moveCamera(0, 0, 3.4);
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('texts-zoomed.png');
});
