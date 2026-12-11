import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 15 (ADR-0024): roofs – hip roofs for any outline, gable roofs for rectangles.

async function mapCommand(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

const L_SHAPE = {
  type: 'polygon',
  points: [
    { x: 2, y: 2 },
    { x: 11, y: 2 },
    { x: 11, y: 6 },
    { x: 6, y: 6 },
    { x: 6, y: 11 },
    { x: 2, y: 11 },
  ],
};

/** A village corner on grass: an L-shaped house with a hip roof, a hall with a gable roof, a tower. */
async function village(page: Page): Promise<void> {
  await dispatch(page, 'terrain.fill', {
    slot: 2,
    shape: { type: 'rectangle', x: 0, y: 0, width: 30, height: 20 },
  });
  await dispatch(page, 'room.add', { id: 'house', shape: L_SHAPE });
  await dispatch(page, 'roof.add', { id: 'house-roof', shape: L_SHAPE });
  const hall = { type: 'rectangle', x: 14, y: 3, width: 10, height: 5 };
  await dispatch(page, 'room.add', { id: 'hall', shape: hall });
  await dispatch(page, 'roof.add', {
    id: 'hall-roof',
    shape: hall,
    form: 'gable',
    style: { builtin: 'roof-slate' },
  });
  const tower = { type: 'ellipse', cx: 19, cy: 14, rx: 3, ry: 3 };
  await dispatch(page, 'room.add', { id: 'tower', shape: tower });
  await dispatch(page, 'roof.add', {
    id: 'tower-roof',
    shape: tower,
    style: { builtin: 'roof-thatch' },
    pitch: 50,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
}

test('roofs: a hip roof over an L, a gable roof over a hall, a round tower', async ({ page }) => {
  await openEditor(page);
  await village(page);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs.png');
});

test('roofs in moonlight: their slopes lit by the moon, their shadows on the ground', async ({
  page,
}) => {
  await openEditor(page);
  await village(page);
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs-moon.png');
});

const at = async (page: Page, cx: number, cy: number) => {
  const box = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(
    ([x, y]) =>
      window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
    [cx, cy] as const,
  );
  return { x: (box?.x ?? 0) + p.x, y: (box?.y ?? 0) + p.y };
};
const roofOf = (page: Page) =>
  page.evaluate(() =>
    window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
      (e) => e.kind === 'roof',
    ),
  );

test('roof tool (Q): drag a rectangle for a hip roof; select it, make it a gable roof; outlines only', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 12, y: 7, width: 8, height: 5 },
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.locator('canvas').click({ position: { x: 5, y: 5 } }); // focus the map
  await page.keyboard.press('q');
  await expect(page.getByTestId('roof-form')).toBeVisible();
  const from = await at(page, 12, 7);
  const to = await at(page, 20, 12);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  expect(await roofOf(page)).toMatchObject({ kind: 'roof', form: 'hip', pitch: 35 });
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.session.document.history.undoLabel),
  ).toBe('Add roof');
  // The select tool picks the roof (it lies above the room) and its panel changes it.
  await page.keyboard.press('e');
  const mid = await at(page, 16, 9.5);
  await page.mouse.click(mid.x, mid.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Roof');
  await page.getByTestId('roof-panel-form').selectOption('gable');
  expect(await roofOf(page)).toMatchObject({ form: 'gable' });
  // Outlines only: a click inside reaches the room again.
  await page.getByTestId('show-roofs').uncheck();
  const empty = await at(page, 26, 17);
  await page.mouse.click(empty.x, empty.y);
  await page.mouse.click(mid.x, mid.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Room');
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('roofs-outline.png');
});

test('export: roofs only on request in PNG; in the Foundry scene as the level foreground with a ceiling', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  const hall = { type: 'rectangle', x: 2, y: 2, width: 6, height: 4 };
  await dispatch(page, 'room.add', { shape: hall });
  await dispatch(page, 'roof.add', { id: 'roof', shape: hall, overhang: 0 });
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as {
      last: { width: number; rgba: Uint8Array } | null;
      packages: Map<
        string,
        {
          plan: { path: string; bytes?: Uint8Array }[];
          images: Map<string, { format: string; width: number; rgba: Uint8Array }>;
        }
      >;
    };
    // The centre of cell (3, 3), inside the hall, near the roof's eave.
    const pixel = (img: { width: number; rgba: Uint8Array }, cx: number, cy: number) =>
      Array.from(
        img.rgba.slice(
          ((cy * 32 + 16) * img.width + (cx * 32 + 16)) * 4,
          ((cy * 32 + 16) * img.width + (cx * 32 + 16)) * 4 + 4,
        ),
      );
    const png = async (roofs: boolean) => {
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: 32,
        grid: false,
        floorId: null,
        roofs,
      });
      if (!sink.last) throw new Error('no export');
      return pixel(sink.last, 3, 3);
    };
    const without = await png(false);
    const withRoofs = await png(true);
    const done = await c.exportFoundryScene({ path: 'house.lcscene', pixelsPerGrid: 32 });
    const pkg = sink.packages.get('house.lcscene');
    if (!done || !pkg) throw new Error('no package');
    const scene = JSON.parse(new TextDecoder().decode(pkg.plan[0]?.bytes)) as {
      scene: {
        levels: { foreground: { src: string | null } }[];
        regions: {
          name: string;
          behaviors: { system: { placement: string; occlusion: boolean } }[];
        }[];
      };
    };
    const fg = pkg.images.get('levels/0-roofs.webp');
    const bg = pkg.images.get('levels/0.webp');
    return {
      without,
      withRoofs,
      paths: pkg.plan.map((f) => f.path),
      foreground: scene.scene.levels[0]?.foreground.src,
      ceiling: scene.scene.regions.map((r) => [
        r.name,
        r.behaviors[0]?.system.placement,
        r.behaviors[0]?.system.occlusion,
      ]),
      fgFormat: fg?.format,
      fgAlpha: fg ? [pixel(fg, 3, 3)[3], pixel(fg, 10, 6)[3]] : null,
      bgInside: bg ? pixel(bg, 3, 3) : null,
    };
  });
  // Without roofs the hall's floor shows; with them, the roof.
  expect(result.withRoofs).not.toEqual(result.without);
  expect(result.paths).toEqual(['scene.json', 'levels/0.webp', 'levels/0-roofs.webp']);
  expect(result.foreground).toBe('levels/0-roofs.webp');
  expect(result.ceiling).toEqual([['Ground floor roof', 'top', true]]);
  expect(result.fgFormat).toBe('webp-alpha');
  expect(result.fgAlpha).toEqual([255, 0]); // the roof opaque, elsewhere transparent
  // The level's own image is the floor without the roof.
  expect(result.bgInside).toEqual(result.without);
});

test('zoomed: ridge, hips and the eave strip of a hip roof', async ({ page }) => {
  await openEditor(page);
  await village(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    c.fit();
    // The corner where the L's two wings meet: hips, the valley and the ridges.
    const p = c.toScreen({ x: 6 * 256, y: 4 * 256 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 3);
  });
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await expect(page).toHaveScreenshot('roofs-zoom.png', {
    clip: {
      x: box.x + box.width / 2 - 200,
      y: box.y + box.height / 2 - 200,
      width: 400,
      height: 400,
    },
  });
});

test('tiled export with roofs gives the one-pass image', async ({ page }) => {
  await openEditor(page);
  await village(page);
  await mapCommand(page, 'map.setSun', { preset: 'moon' });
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
        roofs: true,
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
