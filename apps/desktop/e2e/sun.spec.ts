import { expect, test, type Page } from '@playwright/test';
import {
  buildPortalScene,
  dispatch,
  expectPanelScreenshot,
  menu,
  openEditor,
  settled,
} from './scenes';

// Phase 15 (ADR-0023): moon or sun light from one direction with long shadows.

/** The map background (MAP_BACKGROUND, 0x232833): what the light multiplies where nothing is drawn. */
const BG = [0x23, 0x28, 0x33];

/** A map-level command (no layer). */
async function mapCommand(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

/** Exports at `ppg` px per cell without grid and returns the RGB of the given cell positions. */
async function exportCells(
  page: Page,
  cells: readonly [number, number][],
  ppg = 64,
): Promise<number[][]> {
  return page.evaluate(
    async ([pts, size]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: size,
        grid: false,
        floorId: null,
      });
      const img = sink.last;
      if (!img) throw new Error('no export');
      return pts.map(([x, y]) => {
        const i = (Math.round(y * size) * img.width + Math.round(x * size)) * 4;
        return Array.from(img.rgba.slice(i, i + 3));
      });
    },
    [cells, ppg] as const,
  );
}

const channels = (hex: string, scale = 1) =>
  [0, 2, 4].map((k) => (parseInt(hex.slice(k, k + 2), 16) / 255) * scale);

const expectNear = (actual: number[] | undefined, expected: number[], label: string) => {
  for (const [k, e] of expected.entries())
    expect(
      Math.abs((actual?.[k] ?? -1) - e),
      `${label}: rgb ${String(actual)}, expected ${expected.map((v) => v.toFixed(1)).join(',')}`,
    ).toBeLessThanOrEqual(2);
};

test('a wall throws a shadow of story height ÷ tan(elevation); the window lets the moon through', async ({
  page,
}) => {
  await openEditor(page);
  await mapCommand(page, 'map.setProperties', { widthCells: 16, heightCells: 10 });
  await mapCommand(page, 'map.setShadowStyle', {
    objects: { enabled: false },
    walls: { enabled: false },
  });
  // A free wall from (5, 1) to (5, 9) with a window at (5, 5); shadows fall to the right (0°),
  // at 45° a 4-cell story throws them 4 cells.
  await dispatch(page, 'wall.draw', {
    points: [
      { x: 5, y: 1 },
      { x: 5, y: 9 },
    ],
  });
  await dispatch(page, 'window.place', { near: { x: 5, y: 5 } });
  await mapCommand(page, 'map.setSun', {
    preset: 'moon',
    direction: 0,
    elevation: 45,
    softness: 0,
  });
  await settled(page);
  const [shade, lit, window, far] = await exportCells(page, [
    [7, 2.5], // behind the wall
    [12, 2.5], // beyond the shadow (4 cells)
    [7, 5], // behind the window
    [10.5, 7.5], // just beyond the shadow's end
  ]);
  const ambient = channels('303848');
  const moon = channels('a0b0d8', 0.55);
  const unlit = BG.map((c, k) => c * (ambient[k] ?? 0));
  const moonlit = BG.map((c, k) => c * ((ambient[k] ?? 0) + (moon[k] ?? 0)));
  expectNear(shade, unlit, 'in the wall shadow');
  expectNear(lit, moonlit, 'beyond the shadow');
  expectNear(window, moonlit, 'through the window');
  expectNear(far, moonlit, 'past 4 cells');
});

/** The portal scene at night on grass, with objects of several heights. */
async function moonScene(page: Page): Promise<void> {
  await dispatch(page, 'terrain.fill', {
    slot: 2,
    shape: { type: 'rectangle', x: 0, y: 0, width: 30, height: 20 },
  });
  await buildPortalScene(page);
  const place = (path: string, x: number, y: number, height?: number) =>
    dispatch(page, 'asset.place', {
      pack: 'mini0001',
      path,
      x: x * 256,
      y: y * 256,
      ...(height !== undefined && { height }),
    });
  // In the moonlit open ground at the top right (the test pack's images are opaque squares).
  await place('textures/objects/crate_1x1.png', 22, 3, 3); // a tall object: 3 ÷ tan 25° cells
  await place('textures/objects/table_2x1.png', 26, 5.5); // default height 0.75 (a table)
  await place('textures/objects/Barrel.WEBP', 21, 8); // default 0.75 (a barrel)
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
}

test('moonlight: long shadows of walls and objects towards the lower right', async ({ page }) => {
  await openEditor(page);
  await moonScene(page);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('sun-moon.png');
});

test('zoomed: long shadows of a tall and two low objects on open ground', async ({ page }) => {
  await openEditor(page);
  await moonScene(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    c.fit();
    const p = c.toScreen({ x: 24 * 256, y: 6 * 256 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 2.5);
  });
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await expect(page).toHaveScreenshot('sun-zoom.png', {
    clip: {
      x: box.x + box.width / 2 - 200,
      y: box.y + box.height / 2 - 200,
      width: 400,
      height: 400,
    },
  });
});

test('tiled export with moonlight gives the one-pass image', async ({ page }) => {
  await openEditor(page);
  await moonScene(page);
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { rgba: Uint8Array } | null };
    const run = async (maxTile: number) => {
      const ok = await c.exportMap({
        path: 'map.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
        maxTile,
      });
      if (!ok || !sink.last) throw new Error('export failed');
      return sink.last.rgba;
    };
    const single = await run(4096);
    const tiled = await run(70);
    let differing = 0;
    let maxDiff = 0;
    for (let i = 0; i < single.length; i++) {
      const d = Math.abs((single[i] ?? 0) - (tiled[i] ?? 0));
      if (d > 0) differing++;
      maxDiff = Math.max(maxDiff, d);
    }
    return { differing, maxDiff, total: single.length };
  });
  // As for the plain image (Q-029): one rounding step at another tile offset; a seam would differ
  // by far more, on whole lines.
  expect(result.maxDiff).toBeLessThanOrEqual(1);
  expect(result.differing).toBeLessThan(result.total * 0.001);
});

test('Lighting panel: Moon turns on the moon in one undo step; its values are set there', async ({
  page,
}) => {
  await openEditor(page);
  await menu(page, 'map.lighting');
  await page.getByTestId('sun-moon').click();
  const lighting = () =>
    page.evaluate(() => window.__lumencarta?.controller?.session.document.state.lighting);
  expect(await lighting()).toMatchObject({
    ambient: '303848',
    sun: { enabled: true, direction: 45, elevation: 25, color: 'a0b0d8' },
  });
  await page.getByTestId('sun-elevation').fill('60');
  await page.getByTestId('sun-elevation').dispatchEvent('change');
  expect((await lighting())?.sun?.elevation).toBe(60);
  await expectPanelScreenshot(page.getByTestId('lighting-panel'), 'lighting-sun-panel.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
  await menu(page, 'edit.undo');
  await menu(page, 'edit.undo');
  expect(await lighting()).toEqual({ ambient: 'ffffff', baked: true, foundry: 'vision' });
});

test('the height of an object: set in its panel, back to the default for its kind', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'asset.place', {
    id: 'crate',
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 640,
    y: 640,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setTool('select');
    window.__lumencarta?.controller?.select(['crate']);
  });
  const height = page.getByTestId('asset-height');
  await expect(height).toHaveValue('0.75'); // a crate's default
  await height.fill('2.5');
  await height.press('Enter');
  const crate = () =>
    page.evaluate(() =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (e) => e.id === 'crate',
      ),
    );
  expect(await crate()).toMatchObject({ height: 2.5 });
  await page.getByTestId('asset-height-default').click();
  expect(await crate()).not.toHaveProperty('height');
  await expect(height).toHaveValue('0.75');
});

/** The light map's work for the moon or sun light so far. */
async function sunStats(page: Page): Promise<{ shadows: number; masks: number }> {
  const stats = await page.evaluate(() => window.__lumencarta?.controller?.sunStats());
  if (!stats) throw new Error('no light map');
  return stats;
}

const IMAGES = [
  'textures/objects/crate_1x1.png',
  'textures/objects/table_2x1.png',
  'textures/objects/Barrel.WEBP',
];

test('a change computes the long shadows of the changed objects only (UI-16)', async ({ page }) => {
  await openEditor(page);
  await mapCommand(page, 'map.setProperties', { widthCells: 30, heightCells: 20 });
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
  // 40 objects in moonlight, as a forest map has them.
  await page.evaluate((images) => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    for (let i = 0; i < 40; i++) {
      const r = c.session.dispatch({
        type: 'asset.place',
        params: {
          layerId: c.activeLayer()?.layerId,
          id: `o${String(i)}`,
          pack: 'mini0001',
          path: images[i % images.length] ?? '',
          x: (2 + (i % 8) * 3.5) * 256,
          y: (2 + Math.floor(i / 8) * 3.5) * 256,
          height: 1 + (i % 4),
        },
      });
      if (!r.ok) throw new Error(r.error.message);
    }
  }, IMAGES);
  await settled(page);
  const before = await sunStats(page);
  await dispatch(page, 'asset.place', {
    pack: 'mini0001',
    path: IMAGES[0],
    x: 15 * 256,
    y: 18 * 256,
    height: 2,
  });
  await settled(page);
  const placed = await sunStats(page);
  // Before the fix every change computed the shadows of all 41 objects and the walls again.
  expect(placed.shadows - before.shadows).toBe(1);
  expect(placed.masks - before.masks).toBe(1);
  await mapCommand(page, 'asset.update', { assets: [{ id: 'o7', x: 20 * 256 }] });
  await settled(page);
  const moved = await sunStats(page);
  expect(moved.shadows - placed.shadows).toBe(1);
});

test('outlines that finish loading together update the long shadows once (UI-16)', async ({
  page,
}) => {
  await openEditor(page);
  await mapCommand(page, 'map.setProperties', { widthCells: 16, heightCells: 10 });
  await mapCommand(page, 'map.setShadowStyle', {
    objects: { enabled: false },
    walls: { enabled: false },
  });
  await mapCommand(page, 'map.setSun', {
    preset: 'moon',
    direction: 0,
    elevation: 45,
    softness: 0,
  });
  // Three images not loaded yet, placed at once: their outlines load together.
  const before = await page.evaluate((images) => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    images.forEach((path, i) => {
      const r = c.session.dispatch({
        type: 'asset.place',
        params: {
          layerId: c.activeLayer()?.layerId,
          pack: 'mini0001',
          path,
          x: 3 * 256,
          y: (2 + i * 3) * 256,
          height: 2,
        },
      });
      if (!r.ok) throw new Error(r.error.message);
    });
    return c.sunStats();
  }, IMAGES);
  if (!before) throw new Error('no light map');
  await settled(page);
  const after = await sunStats(page);
  expect(after.shadows - before.shadows).toBe(3);
  // One mask for the three outlines (before the fix: one update of the light map per outline).
  expect(after.masks - before.masks).toBe(1);
  // The export (its own light map, outlines loaded anew) has the crate's shadow: 2 cells long at
  // 45°, to the right of the crate at (3, 2).
  const [shade, lit] = await exportCells(page, [
    [4.8, 2], // in the shadow, next to the crate
    [6.5, 2], // past its end
  ]);
  const ambient = channels('303848');
  const moon = channels('a0b0d8', 0.55);
  expectNear(
    shade,
    BG.map((c, k) => c * (ambient[k] ?? 0)),
    'in the crate shadow',
  );
  expectNear(
    lit,
    BG.map((c, k) => c * ((ambient[k] ?? 0) + (moon[k] ?? 0))),
    'past the shadow',
  );
});

test('a light map destroyed while its textures and outlines load does not throw (start-up)', async ({
  page,
}) => {
  // At start the app rebuilds its view when the packs are loaded; the old view's light map still
  // had textures and outlines loading, which then touched destroyed objects (reported 2026-12-11).
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openEditor(page);
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const layerId = c.activeLayer()?.layerId;
    for (const [i, path] of [
      'textures/objects/crate_1x1.png',
      'textures/objects/table_2x1.png',
      'textures/objects/Barrel.WEBP',
    ].entries())
      c.session.dispatch({
        type: 'asset.place',
        params: { layerId, pack: 'mini0001', path, x: 512 + i * 512, y: 512 },
      });
    c.session.dispatch({ type: 'light.add', params: { layerId, x: 1024, y: 1024 } });
    c.packsChanged(); // the view with the loading light map is destroyed now
  });
  await settled(page);
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
