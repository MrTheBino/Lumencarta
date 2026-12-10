import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 13 (ADR-0021): the mood brush – darken, tint, lighten; on floors, under objects.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** Exports the map at 32 px per cell and returns the colours at cell centres. */
async function colours(page: Page, cells: readonly (readonly [number, number])[]) {
  return page.evaluate(async (points) => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
    const ok = await c.exportMap({
      path: 'map.png',
      format: 'png',
      pixelsPerGrid: 32,
      grid: false,
      floorId: null,
      maxTile: 4096,
    });
    const image = sink.last;
    if (!ok || !image) throw new Error('export failed');
    return points.map(([x, y]) => {
      const i = ((y * 32 + 16) * image.width + (x * 32 + 16)) * 4;
      return [image.rgba[i] ?? 0, image.rgba[i + 1] ?? 0, image.rgba[i + 2] ?? 0];
    });
  }, cells);
}

test('darken multiplies, tint lays over, lighten screens; objects stay on top', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'room.add', { shape: rect(1, 1, 12, 4) });
  await dispatch(page, 'asset.place', {
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 2.5 * 256,
    y: 2.5 * 256,
  });
  await settled(page);
  const cells = [
    [2, 2], // the crate
    [4, 2], // darkened
    [7, 2], // tinted
    [10, 2], // lightened
  ] as const;
  const before = await colours(page, cells);
  const fill = { softEdge: 0, strength: 1 };
  await dispatch(page, 'paint.fill', { ...fill, shape: rect(1, 1, 5, 4), color: '808080' });
  await dispatch(page, 'paint.fill', {
    ...fill,
    shape: rect(6, 1, 3, 4),
    mode: 'tint',
    color: 'c03020',
  });
  await dispatch(page, 'paint.fill', {
    ...fill,
    shape: rect(9, 1, 3, 4),
    mode: 'lighten',
    color: '808080',
  });
  await settled(page);
  const after = await colours(page, cells);
  const [crate0, dark0, , light0] = before;
  const [crate1, dark1, tint1, light1] = after;
  expect(crate1).toEqual(crate0); // the object lies over the paint of its layer
  // darken with 808080: half as bright (± rounding)
  dark1?.forEach((v, k) => {
    expect(Math.abs(v - Math.round(((dark0?.[k] ?? 0) * 128) / 255))).toBeLessThanOrEqual(2);
  });
  expect(tint1).toEqual([0xc0, 0x30, 0x20]); // tint at full strength: the colour itself
  // lighten with 808080: c + 128 − c · 128 / 255
  light1?.forEach((v, k) => {
    const c = light0?.[k] ?? 0;
    expect(Math.abs(v - Math.round(c + 128 - (c * 128) / 255))).toBeLessThanOrEqual(2);
  });
});

test('zoomed: gloom painted along the walls of a room', async ({ page }) => {
  await openEditor(page);
  await dispatch(page, 'room.add', { shape: rect(2, 2, 6, 4) });
  await dispatch(page, 'paint.stroke', {
    points: [
      { x: 2.3, y: 2.3 },
      { x: 7.7, y: 2.3 },
      { x: 7.7, y: 5.7 },
    ],
    size: 1.5,
    strength: 0.7,
  });
  await dispatch(page, 'paint.stroke', {
    points: [{ x: 3, y: 5.2 }],
    size: 1.2,
    mode: 'tint',
    color: '6e1a1a',
    strength: 0.8,
  });
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    c.fit();
    const p = c.toScreen({ x: 5 * 256, y: 4 * 256 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 2.2);
  });
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await expect(page).toHaveScreenshot('mood-paint.png', {
    clip: {
      x: box.x + box.width / 2 - 260,
      y: box.y + box.height / 2 - 180,
      width: 520,
      height: 360,
    },
  });
});
