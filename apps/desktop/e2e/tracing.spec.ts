import { expect, test, type Page } from '@playwright/test';
import {
  canvasImage,
  dispatch,
  expectPanelScreenshot,
  mapPoint,
  menu,
  openEditor,
  settled,
} from './scenes';

/**
 * A self-made picture of a small map, 600 × 400 px: parchment with a grid of 40 px per cell whose
 * first corner lies at (30, 10), and a room of 5 × 4 cells with its upper left corner at grid
 * corner (3, 2).
 */
async function addPicture(page: Page, path = '/maps/crypt.png'): Promise<void> {
  await page.evaluate(async (p) => {
    const canvas = new OffscreenCanvas(600, 400);
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.fillStyle = '#e8d8b0';
    g.fillRect(0, 0, 600, 400);
    g.fillStyle = '#b08850';
    g.fillRect(150, 90, 200, 160);
    g.fillStyle = '#806040';
    for (let x = 30; x < 600; x += 40) g.fillRect(x - 1, 0, 2, 400);
    for (let y = 10; y < 400; y += 40) g.fillRect(0, y - 1, 600, 2);
    g.strokeStyle = '#c02020';
    g.lineWidth = 6;
    g.strokeRect(150, 90, 200, 160);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const pictures = window.__lumencarta?.controller?.pictures as unknown as {
      files: Map<string, Uint8Array>;
    };
    pictures.files.set(p, new Uint8Array(await blob.arrayBuffer()));
  }, path);
}

/** Runs a command that takes no layer. */
const command = (page: Page, type: string, params: Record<string, unknown>) =>
  page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );

const choose = (page: Page, path = '/maps/crypt.png') =>
  page.evaluate((p) => {
    window.__lumencarta?.controller?.chooseTracing(p);
  }, path);

const setTracing = (page: Page, change: Record<string, unknown>) =>
  page.evaluate((c) => {
    window.__lumencarta?.controller?.setTracing(c);
  }, change);

const tracing = (page: Page) =>
  page.evaluate(() => window.__lumencarta?.controller?.session.document.state.floors[0]?.tracing);

/** The exported image's colours at map points (cells). */
async function exported(
  page: Page,
  points: readonly (readonly [number, number])[],
  request: Record<string, unknown> = {},
): Promise<{ colors: number[][]; dd2vtt: string | null }> {
  return page.evaluate(
    async ([at, more]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as {
        last: { width: number; rgba: Uint8Array; dd2vtt: string | null } | null;
      };
      const done = await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
        ...more,
      });
      if (!done || !sink.last) throw new Error(c.lastError() ?? 'no export');
      const { rgba, width, dd2vtt } = sink.last;
      const colors = at.map(([x, y]) => {
        const i = (Math.round(y * 32) * width + Math.round(x * 32)) * 4;
        return [...rgba.slice(i, i + 3)];
      });
      return { colors, dd2vtt };
    },
    [points, request] as const,
  );
}

/** Fitted: 40 px per cell, first corner of the picture's grid at the map's corner. */
const FITTED = { x: -0.75, y: -0.25, width: 15 };

async function scene(page: Page): Promise<void> {
  await openEditor(page);
  await command(page, 'map.setProperties', { widthCells: 14, heightCells: 9 });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await addPicture(page);
}

test('two clicks fit the picture to the grid, one puts it on a grid corner', async ({ page }) => {
  await scene(page);
  await menu(page, 'map.tracing');
  const panel = page.getByTestId('tracing-panel');
  await expect(panel).toContainText('Choose a picture');
  await choose(page);
  await settled(page);
  // As wide as the map: 14 cells for 600 px, so one of its cells is 14 × 40 / 600 cells wide.
  expect(await tracing(page)).toMatchObject({ x: 0, y: 0, width: 14 });
  const k = 14 / 600;
  const corner = (i: number, j: number) => mapPoint(page, (30 + 40 * i) * k, (10 + 40 * j) * k);

  await page.getByTestId('tracing-fit').click();
  await expect(panel.getByTestId('tracing-hint')).toContainText('Click a grid corner');
  const a = await corner(1, 5);
  await page.mouse.click(a.x, a.y);
  const b = await corner(9, 5);
  await page.mouse.click(b.x, b.y);
  await expect(panel.getByTestId('tracing-cells')).toHaveValue('7'); // what they span now
  await settled(page);
  await expectPanelScreenshot(panel, 'tracing-panel.png');
  await panel.getByTestId('tracing-cells').fill('8');
  await panel.getByTestId('tracing-apply').click();
  expect((await tracing(page))?.width).toBeCloseTo(15, 0);

  await page.getByTestId('tracing-corner').click();
  // The first point did not move: clicking it again puts it on the nearest corner.
  await page.mouse.click(a.x, a.y);
  const fitted = await tracing(page);
  const at = {
    x: (fitted?.x ?? 0) + ((30 + 40) * (fitted?.width ?? 0)) / 600,
    y: (fitted?.y ?? 0) + ((10 + 200) * (fitted?.width ?? 0)) / 600,
  };
  // One screen pixel is about 1/50 cell here.
  expect(Math.abs(at.x - Math.round(at.x))).toBeLessThan(0.03);
  expect(Math.abs(at.y - Math.round(at.y))).toBeLessThan(0.03);
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.filter((s) => s === 'Change tracing image')).toHaveLength(3);
  // Escape ends choosing points without a change.
  await page.getByTestId('tracing-fit').click();
  await page.keyboard.press('Escape');
  await expect(panel.getByTestId('tracing-hint')).toBeHidden();
});

test('walls drawn over the fitted picture line up with it', async ({ page }) => {
  await scene(page);
  await choose(page);
  await setTracing(page, { ...FITTED, opacity: 1 });
  await settled(page);
  // The middles of the picture's red walls, exactly on grid lines: corner (3, 2), 5 × 4 cells.
  const { colors } = await exported(
    page,
    [
      [3, 3.5],
      [5.5, 2],
      [8, 3.5],
      [5.5, 6],
    ],
    { tracing: true },
  );
  for (const c of colors) expect(c).toEqual([0xc0, 0x20, 0x20]);
  await setTracing(page, { opacity: 0.5 });
  await page.evaluate(() => {
    const ui = window.__lumencarta?.ui;
    if (ui) ui.message = null; // the note about the export
  });
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 3, y: 2, width: 5, height: 4 },
    floor: null,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('tracing-under.png');
  await setTracing(page, { place: 'over' });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('tracing-over.png');
});

test('a dark map and its look do not change the picture', async ({ page }) => {
  await scene(page);
  await choose(page);
  await setTracing(page, { ...FITTED, opacity: 1 });
  await settled(page);
  const before = await canvasImage(page);
  await command(page, 'map.setLighting', { ambient: '101010' });
  await command(page, 'map.setLook', { preset: 'gloom' });
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.toggleGrid(); // the grid is lit like the map
  });
  await settled(page);
  const dark = await canvasImage(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.undo();
    c?.undo();
  });
  await settled(page);
  const light = await canvasImage(page);
  expect(dark.equals(light)).toBe(true);
  expect(before.equals(light)).toBe(false); // the grid was on
});

test('exports have the picture only when asked for, and never its path', async ({ page }) => {
  await scene(page);
  await choose(page);
  await setTracing(page, { ...FITTED, opacity: 1 });
  const plain = await exported(page, [[1.5, 1.5]]);
  expect(plain.colors[0]).toEqual([0x23, 0x28, 0x33]);
  const vtt = await exported(page, [[1.5, 1.5]], { format: 'dd2vtt' });
  expect(vtt.dd2vtt).not.toContain('crypt.png');
  expect(vtt.colors[0]).toEqual([0x23, 0x28, 0x33]);
  const asked = await exported(page, [[1.5, 1.5]], { tracing: true });
  expect(asked.colors[0]).toEqual([0xe8, 0xd8, 0xb0]);
  // Tiled like in one pass.
  const whole = await exported(page, [[0, 0]], { tracing: true });
  const tiled = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { rgba: Uint8Array } };
    const request = { path: 'a.png', format: 'png', pixelsPerGrid: 32, grid: false } as const;
    await c.exportMap({ ...request, floorId: null, tracing: true });
    const one = sink.last.rgba.slice();
    await c.exportMap({ ...request, floorId: null, tracing: true, maxTile: 128 });
    const many = sink.last.rgba;
    let worst = 0;
    one.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - (many[i] ?? 0)))));
    return worst;
  });
  expect(whole.colors).toHaveLength(1);
  expect(tiled).toBeLessThanOrEqual(1);
  // The export panel offers it, switched off.
  await menu(page, 'file.export');
  await expect(page.getByTestId('export-tracing')).not.toBeChecked();
});

test('previews show the picture over the map or alone', async ({ page }) => {
  await scene(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 0, y: 0, width: 14, height: 9 },
  });
  await choose(page);
  await setTracing(page, { ...FITTED, opacity: 0.5, visible: false });
  const at = (mode: 'none' | 'over' | 'only') =>
    page.evaluate(async (m) => {
      const r = (await window.__lumencarta?.controller?.previewImage({
        floorId: null,
        maxSize: 448,
        light: true,
        ambient: null,
        region: null,
        tracing: m,
      })) as { ok: boolean; image: { data: string } };
      const blob = await (await fetch(`data:image/png;base64,${r.image.data}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      g?.drawImage(bitmap, 0, 0);
      return [...(g?.getImageData(48, 48, 1, 1).data.slice(0, 3) ?? [])]; // cell (1.5, 1.5)
    }, mode);
  const none = await at('none');
  expect(await at('only')).toEqual([0xe8, 0xd8, 0xb0]);
  const over = await at('over');
  [0xe8, 0xd8, 0xb0].forEach((v, k) => {
    expect(Math.abs((over[k] ?? 0) - (v + (none[k] ?? 0)) / 2)).toBeLessThanOrEqual(1.5);
  });
});

test('a missing file is named once, and found again when chosen again', async ({ page }) => {
  await scene(page);
  await choose(page, '/gone/crypt.png');
  await expect(page.getByTestId('message')).toContainText('/gone/crypt.png');
  await menu(page, 'map.tracing');
  await expect(page.getByTestId('tracing-missing')).toBeVisible();
  const before = await canvasImage(page);
  await addPicture(page, '/gone/crypt.png');
  await choose(page, '/gone/crypt.png');
  await settled(page);
  await expect(page.getByTestId('tracing-missing')).toBeHidden();
  expect((await canvasImage(page)).equals(before)).toBe(false);
});
