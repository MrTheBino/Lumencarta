import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, mapPoint, menu, openEditor, settled } from './scenes';

// Phase 20 (P20-04): writing, changing and exporting texts by hand.

const texts = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors ?? [])
      .flatMap((f) => f.layers)
      .flatMap((l) => l.elements)
      .filter((e) => e.kind === 'text')
      .map((e) => ({ ...e })),
  );
const undoSteps = (page: Page) =>
  page.evaluate(() => {
    const s = window.__lumencarta?.controller?.session;
    let steps = 0;
    while (s?.document.history.canUndo) {
      s.undo();
      steps++;
    }
    return steps;
  });

async function click(page: Page, x: number, y: number) {
  const p = await mapPoint(page, x, y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
}

test('typing a text and clicking writes it; one undo step each', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press('z');
  await expect(page.getByTestId('text-words')).toBeFocused();
  await page.keyboard.type('Alter Turm'); // letters go into the text, not to the tools
  await click(page, 10, 6);
  await page.getByTestId('text-style-number').click();
  await page.getByTestId('text-words').fill('12');
  await click(page, 15, 10);
  const all = await texts(page);
  expect(all).toEqual([
    expect.objectContaining({ text: 'Alter Turm', x: 2560, y: 1536, font: 'cinzel', size: 1 }),
    expect.objectContaining({ text: '12', x: 3840, y: 2560, size: 0.8, bold: true }),
  ]);
  expect(await undoSteps(page)).toBe(2);
});

test('without words nothing is written, and the editor says why', async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press('z');
  await click(page, 10, 6);
  expect(await texts(page)).toEqual([]);
  await expect(page.getByText('Type the text first')).toBeVisible();
});

test('a text is picked by its box, dragged, changed, duplicated and deleted', async ({ page }) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 5, y: 3, width: 12, height: 8 },
  });
  await dispatch(page, 'text.add', { id: 't', text: 'Crypt', x: 10, y: 6, size: 2, rotation: 90 });
  await settled(page);
  await page.keyboard.press('e');
  // The text stands upright: above its middle is text, beside it the room.
  await click(page, 10, 7.5);
  await expect(page.getByTestId('text-words')).toHaveValue('Crypt');
  const from = await mapPoint(page, 10, 7.5);
  const to = await mapPoint(page, 13, 8.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const moved = (await texts(page))[0];
  expect([Number(moved?.['x']), Number(moved?.['y'])].map(Math.round)).toEqual([13 * 256, 7 * 256]);

  await page.getByTestId('text-words').fill('Old crypt');
  await page.getByTestId('text-font').selectOption('kalam');
  await page.getByTestId('text-gm').check();
  await page.getByTestId('text-box').check();
  expect((await texts(page))[0]).toMatchObject({
    text: 'Old crypt',
    font: 'kalam',
    audience: 'gm',
    box: { fill: 'f5eed9' },
  });
  await page.getByTestId('text-outline').uncheck();
  await page.getByTestId('text-outline').blur();
  await page.keyboard.press('Control+d');
  const [a, b] = await texts(page);
  expect({ ...b, id: 't', x: a?.['x'], y: a?.['y'] }).toEqual(a); // without outline, as the first
  await page.keyboard.press('Delete');
  expect(await texts(page)).toHaveLength(1);
});

test('the picker takes over words and look', async ({ page }) => {
  await openEditor(page);
  const look = { font: 'grenze-gotisch', size: 1.5, color: '803020', outline: null, width: 6 };
  await dispatch(page, 'text.add', { text: 'Friedhof', x: 8, y: 6, ...look });
  await settled(page);
  await page.keyboard.press('j');
  await click(page, 8, 6);
  await expect(page.getByTestId('text-words')).toHaveValue('Friedhof');
  await click(page, 20, 12);
  const [first, second] = await texts(page);
  expect(second).toEqual({ ...first, id: second?.id, x: 20 * 256, y: 12 * 256 });
});

test('texts for the game master: hidden from view and picking, left out of the export', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'text.add', { text: 'Falle', x: 10, y: 6, size: 2, audience: 'gm' });
  await dispatch(page, 'text.add', { text: 'Turm', x: 20, y: 6, size: 2 });
  await settled(page);
  const at = () =>
    page.evaluate(() => {
      const c = window.__lumencarta?.controller;
      return c?.elementAt(c.toScreen({ x: 2560, y: 1536 }))?.kind;
    });
  expect(await at()).toBe('text');
  await menu(page, 'view.gmTexts');
  expect(await at()).toBeUndefined();
  await menu(page, 'file.export');
  await expect(page.getByTestId('export-gm-hint')).toHaveText(
    '1 text for the game master is left out.',
  );
  await page.getByTestId('export-gm-texts').check();
  await expect(page.getByTestId('export-gm-hint')).toBeHidden();
});

test('the text tool and the marks of texts for the game master', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 15, heightCells: 10 },
    });
    window.__lumencarta?.controller?.fit();
  });
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 5, y: 1, width: 9, height: 8 },
  });
  await page.keyboard.press('z');
  await page.getByTestId('text-style-note').click();
  await page.getByTestId('text-words').fill('1. Eine Truhe mit 35 Goldstücken.');
  await click(page, 10, 3);
  await page.getByTestId('text-style-number').click();
  await page.getByTestId('text-words').fill('1');
  await click(page, 10, 6);
  await page.mouse.move(5, 5);
  // A whole number: the browser writes 0.8 or 0,8, as the system does.
  await page.getByTestId('text-size').fill('1');
  await page.getByTestId('text-size').blur();
  await settled(page);
  await expectPanelScreenshot(page.getByTestId('text-panel'), 'text-panel.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
  await page.keyboard.press('v');
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('texts-gm-marks.png');
});
