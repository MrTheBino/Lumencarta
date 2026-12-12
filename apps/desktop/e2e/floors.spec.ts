import { expect, test, type Page } from '@playwright/test';
import { dispatch, menu, openEditor, settled } from './scenes';

// Phase 12 (P12-04): the floor below shows through, openings cut a floor, stairs, ladders and
// trapdoors in Lumencarta's own look.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/**
 * Ground floor: a hall with stairs, a ladder and a trapdoor. Upper floor: a smaller room shifted
 * to the right with an opening over the stairs (the stairwell) and a gallery hole. Leaves the
 * upper floor active.
 */
async function towerScene(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 14, heightCells: 9 },
    }),
  );
  await dispatch(page, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
  await dispatch(page, 'room.add', { id: 'hall', shape: rect(1, 1, 8, 7) });
  await dispatch(page, 'connection.add', {
    id: 'stairs',
    x: 6,
    y: 2,
    width: 1,
    height: 3,
    toFloor: 'up',
  });
  await dispatch(page, 'connection.add', {
    id: 'ladder',
    type: 'ladder',
    x: 2,
    y: 6,
    width: 2,
    height: 1,
    toFloor: 'up',
  });
  await dispatch(page, 'connection.add', {
    id: 'trapdoor',
    type: 'trapdoor',
    x: 2,
    y: 2,
    width: 1,
    height: 1,
    toFloor: 'up',
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setActiveLayer('up-main');
  });
  await dispatch(page, 'room.add', { id: 'upper', shape: rect(5, 1, 8, 6) });
  await dispatch(page, 'opening.add', { id: 'well', shape: rect(6, 2, 1, 3) });
  await dispatch(page, 'opening.add', { id: 'gallery', shape: rect(9, 3, 2, 2) });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
}

test('the floor below shows faintly; openings show it fully', async ({ page }) => {
  await openEditor(page);
  await towerScene(page);
  await expect(page.locator('canvas')).toHaveScreenshot('floors-below.png');
});

test('with "Floor below" off, only the openings show the floor below', async ({ page }) => {
  await openEditor(page);
  await towerScene(page);
  await menu(page, 'view.floorBelow');
  await settled(page);
  const stored = await page.evaluate(() => {
    const c = window.__lumencarta?.controller as unknown as {
      ui: { settings: { floorBelow: boolean } };
    };
    return c.ui.settings.floorBelow;
  });
  expect(stored).toBe(false);
  await expect(page.locator('canvas')).toHaveScreenshot('floors-below-off.png');
});

/** Zooms onto a map point (cells) and returns the clip of the centre. */
async function zoomOn(page: Page, cx: number, cy: number, factor: number) {
  await page.evaluate(
    ([x, y, f]) => {
      const c = window.__lumencarta?.controller;
      const box = document.querySelector('canvas')?.getBoundingClientRect();
      if (!c || !box) return;
      c.fit();
      const p = c.toScreen({ x: x * 256, y: y * 256 });
      c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, f);
    },
    [cx, cy, factor] as const,
  );
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return {
    x: box.x + box.width / 2 - 210,
    y: box.y + box.height / 2 - 210,
    width: 420,
    height: 420,
  };
}

test('zoomed: stairs, a ladder and a trapdoor in their own look', async ({ page }) => {
  await openEditor(page);
  await towerScene(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setActiveLayer('id-3'); // back to the ground floor
  });
  await expect(page).toHaveScreenshot('floors-connections.png', {
    clip: await zoomOn(page, 4.5, 4.5, 1.2), // cells 2–7: all three
  });
});

test('the image of a floor shows the background colour in its openings', async ({ page }) => {
  await openEditor(page);
  await towerScene(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as {
      last: { width: number; rgba: Uint8Array } | null;
    };
    const ok = await c.exportMap({
      path: 'upper.png',
      format: 'png',
      pixelsPerGrid: 32,
      grid: false,
      floorId: 'up',
      maxTile: 4096,
    });
    if (!ok || !sink.last) throw new Error('export failed');
    const image = sink.last;
    const px = (x: number, y: number) => {
      const i = (y * image.width + x) * 4;
      return Array.from(image.rgba.slice(i, i + 3));
    };
    return {
      background: px(16, 16), // cell (0, 0): outside every room
      well: px(6 * 32 + 16, 3 * 32 + 16), // in the stairwell, over the stairs below
      gallery: px(10 * 32 - 4, 4 * 32), // in the gallery hole
      room: px(8 * 32 + 16, 5 * 32 + 16), // the upper room's floor
    };
  });
  expect(result.well).toEqual(result.background);
  expect(result.gallery).toEqual(result.background);
  expect(result.room).not.toEqual(result.background);
});

// Q-167: everything below an opening disappeared next to a painted floor with a soft edge.
test('an opening changes only its own area: soft floors, objects, a layer above', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 12, heightCells: 8 } });
    const ground = c?.activeLayer()?.layerId;
    const floorId = c?.activeLayer()?.floorId;
    for (const id of ['rooms', 'top'])
      c?.session.dispatch({ type: 'layer.add', params: { floorId, id, name: id } });
    if (ground) c.setActiveLayer(ground);
  });
  await dispatch(page, 'pattern.add', { shape: rect(0.5, 0.5, 3, 3) });
  await dispatch(page, 'pattern.add', { shape: rect(4, 0.5, 4, 3), edge: { width: 0.5 } });
  await dispatch(page, 'room.add', { shape: rect(0.5, 4.5, 3, 3) });
  await dispatch(page, 'room.add', { layerId: 'rooms', shape: rect(6, 2, 5, 5) });
  await dispatch(page, 'pattern.add', { layerId: 'top', shape: rect(9, 0.5, 2, 2) });
  // Exports the map and keeps the image in the page: too large to send back and forth.
  const image = (name: 'before' | 'after') =>
    page.evaluate(async (key) => {
      const c = window.__lumencarta?.controller;
      const sink = c?.exportSink as unknown as { last: { rgba: Uint8Array } | null };
      const ok = await c?.exportMap({
        path: 'openings.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: c.activeLayer()?.floorId ?? '',
        maxTile: 4096,
      });
      if (!ok || !sink.last) throw new Error('export failed');
      (window as unknown as Record<string, Uint8Array>)[key] = sink.last.rgba.slice();
    }, name);
  await image('before');
  // Two overlapping openings: over the soft floor and the room.
  await dispatch(page, 'opening.add', { layerId: 'rooms', shape: rect(7, 3, 2, 2) });
  await dispatch(page, 'opening.add', { layerId: 'rooms', shape: rect(8, 4, 2, 2) });
  // An island of floor left in the first one.
  await dispatch(page, 'opening.subtract', { layerId: 'rooms', shape: rect(7.25, 3.25, 0.5, 0.5) });
  await image('after');
  const result = await page.evaluate(() => {
    const { before, after } = window as unknown as { before: Uint8Array; after: Uint8Array };
    const width = 12 * 32;
    const within = (x: number, y: number, at: number, top: number, size = 2) =>
      x >= at * 32 && x < (at + size) * 32 && y >= top * 32 && y < (top + size) * 32;
    let wrongOutside = 0;
    let keptInside = 0;
    for (let i = 0; i < before.length; i += 4) {
      const x = (i / 4) % width;
      const y = Math.floor(i / 4 / width);
      const cut = (within(x, y, 7, 3) && !within(x, y, 7.25, 3.25, 0.5)) || within(x, y, 8, 4);
      const from = cut ? 0 : i; // the first pixel shows the background
      if ([0, 1, 2].every((k) => before[from + k] === after[i + k])) continue;
      if (cut) keptInside++;
      else wrongOutside++;
    }
    return { wrongOutside, keptInside, size: [before.length, after.length] };
  });
  const size = 12 * 32 * 8 * 32 * 4;
  expect(result).toEqual({ wrongOutside: 0, keptInside: 0, size: [size, size] });
});
