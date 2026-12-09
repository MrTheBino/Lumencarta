import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

/** The map background (MAP_BACKGROUND, 0x232833): the unlit colour where nothing is drawn. */
const BG = [0x23, 0x28, 0x33];

async function setup(page: Page, widthCells: number, heightCells: number): Promise<void> {
  await openEditor(page);
  await page.evaluate(
    ([w, h]) => {
      const c = window.__lumencarta?.controller;
      c?.session.dispatch({
        type: 'map.setProperties',
        params: { widthCells: w, heightCells: h },
      });
      c?.session.dispatch({
        type: 'map.setShadowStyle',
        params: { objects: { enabled: false }, walls: { enabled: false } },
      });
      c?.fit();
    },
    [widthCells, heightCells] as const,
  );
}

/** Exports at 256 px per cell without grid and returns the RGB of the given pixels. */
async function exportPixels(
  page: Page,
  points: readonly [number, number][],
  variant: { light?: boolean; ambient?: string } = {},
): Promise<number[][]> {
  return page.evaluate(
    async ([pts, v]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: 256,
        grid: false,
        floorId: null,
        ...v,
      });
      const img = sink.last;
      if (!img) throw new Error('no export');
      return pts.map(([x, y]) => {
        const i = (y * img.width + x) * 4;
        return Array.from(img.rgba.slice(i, i + 3));
      });
    },
    [points, variant] as const,
  );
}

const expectNear = (actual: number[] | undefined, expected: number[], label: string) => {
  for (const [k, e] of expected.entries())
    expect(
      Math.abs((actual?.[k] ?? -1) - e),
      `${label}: rgb ${String(actual)}, expected ${expected.map((v) => v.toFixed(1)).join(',')}`,
    ).toBeLessThanOrEqual(1.5);
};

// The measured model (dungeondraft-lights.md): image × (ambient + intensity × colour × texture), the
// soft texture falling linearly from 1 at the centre to 0 at range cells.
test('the baked light multiplies the image by ambient + intensity × colour × falloff', async ({
  page,
}) => {
  await setup(page, 4, 4);
  await dispatch(page, 'light.add', { x: 512, y: 512, range: 2, color: '4dd569', intensity: 1 });
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setLighting',
      params: { ambient: 'cccccc' },
    }),
  );
  await settled(page);
  const color = [0x4d, 0xd5, 0x69].map((v) => v / 255);
  const ambient = 0xcc / 255;
  // Distances from the light: 0.5 px (pixel centre), 128.5 and 384.5 px, and outside its reach.
  const at = await exportPixels(page, [
    [512, 512],
    [640, 512],
    [896, 512],
    [1020, 1020],
  ]);
  const expected = (r: number) =>
    BG.map((b, k) => Math.min(255, b * (ambient + (color[k] ?? 0) * Math.max(0, 1 - r / 512))));
  expectNear(at[0], expected(0.7), 'centre');
  expectNear(at[1], expected(128.5), 'a quarter of the range');
  expectNear(at[2], expected(384.5), 'three quarters of the range');
  expectNear(at[3], expected(1e9), 'ambient only');
});

test('walls and closed doors stop light, windows let it through', async ({ page }) => {
  await setup(page, 9, 5);
  // A room (cells 3..6 × 1..4) with a window on its left wall and a closed door on its right wall.
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 3, y: 1, width: 3, height: 3 },
  });
  await dispatch(page, 'window.place', { near: { x: 3, y: 2.5 } });
  await dispatch(page, 'door.place', { near: { x: 6, y: 2.5 } });
  await dispatch(page, 'light.add', { x: 4.5 * 256, y: 2.5 * 256, range: 4, color: 'ffffff' });
  await settled(page);
  // Outside the room, level with the window and the door, and level with plain wall.
  const [window, door, wall] = await exportPixels(page, [
    [Math.round(2.5 * 256), Math.round(2.5 * 256)],
    [Math.round(6.5 * 256), Math.round(2.5 * 256)],
    [Math.round(6.5 * 256), Math.round(1.3 * 256)],
  ]);
  const unlit = BG;
  expectNear(door, unlit, 'behind the closed door');
  expectNear(wall, unlit, 'behind the wall');
  // Behind the window: lit by 1 − 2 cells / 4 cells = 0.5 → × 1.5.
  expectNear(
    window,
    BG.map((b) => b * 1.5),
    'behind the window',
  );
});

test('a door baked open lets the light through', async ({ page }) => {
  await setup(page, 9, 5);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 3, y: 1, width: 3, height: 3 },
  });
  await dispatch(page, 'door.place', { id: 'd', near: { x: 6, y: 2.5 } });
  await dispatch(page, 'portal.setState', { id: 'd', bakeState: 'open' });
  await dispatch(page, 'light.add', { x: 4.5 * 256, y: 2.5 * 256, range: 4, color: 'ffffff' });
  await settled(page);
  const [door] = await exportPixels(page, [[Math.round(6.5 * 256), Math.round(2.5 * 256)]]);
  expectNear(
    door,
    BG.map((b) => b * 1.5),
    'behind the open door',
  );
});

test('export variants: without light, and with another ambient light (night)', async ({ page }) => {
  await setup(page, 4, 4);
  await dispatch(page, 'light.add', { x: 512, y: 512, range: 2, color: 'ffffff' });
  await settled(page);
  const [unlit] = await exportPixels(page, [[512, 512]], { light: false });
  expectNear(unlit, BG, 'without light');
  // Night: ambient 30 % grey; the corner gets only the ambient light, the centre ambient + 1.
  const [corner, centre] = await exportPixels(
    page,
    [
      [1020, 1020],
      [512, 512],
    ],
    { ambient: '4d4d4d' },
  );
  expectNear(
    corner,
    BG.map((b) => (b * 0x4d) / 255),
    'night, ambient only',
  );
  expectNear(
    centre,
    BG.map((b) => b * (0x4d / 255 + 1)),
    'night, at the light',
  );
});

test('lights in the editor: night ambient, light through windows, not through a closed door', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.session.dispatch({ type: 'map.setProperties', params: { widthCells: 12, heightCells: 8 } });
    c?.session.dispatch({ type: 'map.setLighting', params: { ambient: '4d4d4d' } });
    c?.fit();
  });
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 1, width: 6, height: 5 },
  });
  await dispatch(page, 'window.place', { near: { x: 2, y: 3 } });
  await dispatch(page, 'window.place', { near: { x: 5, y: 6 } });
  await dispatch(page, 'door.place', { near: { x: 8, y: 3 } });
  await dispatch(page, 'light.add', { x: 4 * 256, y: 2.5 * 256, range: 5, color: 'ffb060' });
  await dispatch(page, 'light.add', {
    x: 10 * 256,
    y: 6 * 256,
    range: 3,
    color: '80beff',
    intensity: 2,
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('lights.png');
});

test('an object that blocks light casts a light shadow by its outline', async ({ page }) => {
  await setup(page, 8, 4);
  await dispatch(page, 'light.add', { x: 256, y: 512, range: 6, color: 'ffffff' });
  // The crate image is 256 px, opaque: it covers cells 2..3 × 1.5..2.5 (centre 768, 512).
  const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png', x: 768, y: 512 };
  await dispatch(page, 'asset.place', { ...crate, id: 'c', blocksLight: true });
  await settled(page);
  // Behind the crate (as seen from the light), and beside it.
  const behind: [number, number] = [1536, 512];
  const beside: [number, number] = [1536, 10]; // the line from the light passes above the crate
  const [dark, lit] = await exportPixels(page, [behind, beside]);
  expectNear(dark, BG, 'behind the crate');
  const reach = (p: [number, number]) => 1 - Math.hypot(p[0] - 256, p[1] - 512) / (6 * 256);
  expectNear(
    lit,
    BG.map((b) => b * (1 + reach(beside))),
    'beside the crate',
  );
  // Without blocksLight the same point behind it is lit.
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'asset.update',
      params: { assets: [{ id: 'c', blocksLight: false }] },
    }),
  );
  await settled(page);
  const [open] = await exportPixels(page, [behind]);
  expectNear(
    open,
    BG.map((b) => b * (1 + reach(behind))),
    'behind the crate that does not block',
  );
});

/** Renders a preview in the page and reads the given pixels of the decoded PNG. */
async function previewPixels(
  page: Page,
  options: {
    maxSize: number;
    region: { x: number; y: number; width: number; height: number } | null;
  },
  points: readonly [number, number][],
) {
  return page.evaluate(
    async ([o, pts]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const r = (await c.previewImage({ floorId: null, light: true, ambient: null, ...o })) as {
        ok: boolean;
        width: number;
        height: number;
        image: { mimeType: string; data: string };
      };
      const bytes = Uint8Array.from(atob(r.image.data), (ch) => ch.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: r.image.mimeType }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      context.drawImage(bitmap, 0, 0);
      const px = ([x, y]: readonly [number, number]) =>
        Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3));
      return { ok: r.ok, width: r.width, height: r.height, pixels: pts.map(px) };
    },
    [options, points] as const,
  );
}

test('bake_preview: a small PNG of the map with the baked light', async ({ page }) => {
  await setup(page, 4, 2);
  await dispatch(page, 'light.add', { x: 256, y: 256, range: 1, color: 'ffffff' });
  await settled(page);
  // 50 px per cell: the light's centre (cell 1, 1) and a far corner without light.
  const result = await previewPixels(page, { maxSize: 200, region: null }, [
    [50, 50],
    [195, 95],
  ]);
  expect(result).toMatchObject({ ok: true, width: 200, height: 100 });
  expectNear(result.pixels[1], BG, 'outside the light');
  expectNear(
    result.pixels[0],
    BG.map((b) => b * 2),
    'at the light (×2)',
  );
});

test('render_preview of a region: only that part, at the size asked for', async ({ page }) => {
  await setup(page, 4, 2);
  await dispatch(page, 'light.add', { x: 256, y: 256, range: 1, color: 'ffffff' });
  await settled(page);
  // Cells 0.5–1.5 at 100 px per cell: the light's centre is the image centre; the corner is
  // 0.707 cells from it (factor 1 + 1 − 0.707).
  const result = await previewPixels(
    page,
    { maxSize: 100, region: { x: 0.5, y: 0.5, width: 1, height: 1 } },
    [
      [50, 50],
      [0, 0],
    ],
  );
  expect(result).toMatchObject({ ok: true, width: 100, height: 100 });
  expectNear(
    result.pixels[0],
    BG.map((b) => b * 2),
    'centre',
  );
  const r = Math.hypot(0.495, 0.495);
  expectNear(
    result.pixels[1],
    BG.map((b) => b * (2 - r)),
    'corner',
  );
});
