import { expect, test, type Page } from '@playwright/test';
import { dispatch, mapPoint, openEditor, settled } from './scenes';

async function command(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

const object = (name: string, x: number, more: Record<string, unknown> = {}) => ({
  pack: 'color001',
  path: `textures/objects/${name}_1x1.png`,
  x,
  y: 256,
  ...more,
});

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

async function map(page: Page, width: number, height: number) {
  await openEditor(page, '&colorpack');
  await command(page, 'map.setProperties', { widthCells: width, heightCells: height });
  await command(page, 'map.setShadowStyle', {
    objects: { enabled: false },
    walls: { enabled: false },
  });
}

/** Average colour of square areas (cells: centre and half side) in the exported map. */
async function colors(
  page: Page,
  areas: readonly (readonly [number, number, number])[],
  pixelsPerGrid = 64,
): Promise<[number, number, number][]> {
  await settled(page);
  return page.evaluate(
    async ([at, ppg]) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: ppg,
        grid: false,
        floorId: null,
      });
      const img = sink.last;
      if (!img) throw new Error('no export');
      return at.map(([x, y, half]): [number, number, number] => {
        const sum: [number, number, number] = [0, 0, 0];
        let n = 0;
        for (let j = Math.round((y - half) * ppg); j < Math.round((y + half) * ppg); j++)
          for (let i = Math.round((x - half) * ppg); i < Math.round((x + half) * ppg); i++) {
            for (const k of [0, 1, 2] as const)
              sum[k] += img.rgba[(j * img.width + i) * 4 + k] ?? 0;
            n++;
          }
        return [sum[0] / n, sum[1] / n, sum[2] / n];
      });
    },
    [areas, pixelsPerGrid] as const,
  );
}
const grey = ([r, g, b]: [number, number, number]) => (r + g + b) / 3;
const spread = (c: [number, number, number]) => Math.max(...c) - Math.min(...c);

test('rooms, walls, doors, paths and floors are drawn in their colours', async ({ page }) => {
  await map(page, 16, 8);
  const blue = { tint: '2040ff', tintMode: 'recolor' };
  await dispatch(page, 'room.add', { id: 'room', shape: rect(1, 1, 4, 4) });
  await dispatch(page, 'wall.draw', {
    id: 'wall',
    points: [
      { x: 7, y: 1 },
      { x: 7, y: 7 },
    ],
  });
  await dispatch(page, 'door.place', { id: 'door', near: { x: 7, y: 4 } });
  await dispatch(page, 'path.draw', {
    id: 'path',
    points: [
      { x: 9, y: 1 },
      { x: 9, y: 7 },
    ],
    width: 1,
    texture: { builtin: 'path-cobble' },
  });
  await dispatch(page, 'pattern.add', { id: 'floor', shape: rect(11, 1, 4, 4) });
  const places = [
    [3, 1, 0.04], // wall of the room, on its line
    [3, 3, 0.5], // its floor
    [7, 2, 0.04], // free wall
    [7, 4, 0.04], // door
    [9, 4, 0.2], // path
    [13, 3, 0.5], // painted floor
  ] as const;
  const before = await colors(page, places);
  const changes: [string, Record<string, unknown>][] = [
    ['room.setStyle', { id: 'room', wallColor: blue, floorColor: blue }],
    ['wall.setStyle', { id: 'wall', color: blue }],
    ['portal.setStyle', { id: 'door', color: blue }],
    ['path.update', { id: 'path', color: blue }],
    ['pattern.setStyle', { id: 'floor', color: blue }],
  ];
  for (const [type, p] of changes) await command(page, type, p);
  const after = await colors(page, places);
  for (const [i, place] of places.entries()) {
    const [r, g, b] = after[i] ?? [0, 0, 0];
    const red = before[i]?.[0] ?? 0;
    // Red channel × tint: 32, 64, 255 of 255.
    const worst = Math.max(
      Math.abs(r - (red * 32) / 255),
      Math.abs(g - (red * 64) / 255),
      Math.abs(b - red),
    );
    expect(worst, `${String(place)}: ${String(before[i])} → ${String(after[i])}`).toBeLessThan(3);
  }
});

test('saturation, brightness and a colourable floor', async ({ page }) => {
  await map(page, 10, 4);
  const carpet = { pack: 'color001', path: 'textures/patterns/colorable/carpet.png' };
  await dispatch(page, 'pattern.add', {
    id: 'a',
    shape: rect(1, 1, 2, 2),
    texture: { builtin: 'floor-wood' },
  });
  await dispatch(page, 'pattern.add', {
    id: 'b',
    shape: rect(4, 1, 2, 2),
    texture: { builtin: 'floor-wood' },
    color: { adjust: { saturation: -1, brightness: -0.5 } },
  });
  await dispatch(page, 'pattern.add', {
    id: 'c',
    shape: rect(7, 1, 2, 2),
    texture: carpet,
    color: { tint: '00c000' },
  });
  const [plain, dim, green] = await colors(page, [
    [2, 2, 0.5],
    [5, 2, 0.5],
    [8, 2, 0.5],
  ]);
  if (!plain || !dim || !green) throw new Error('no colours');
  expect(spread(plain)).toBeGreaterThan(30);
  expect(spread(dim)).toBeLessThan(2);
  expect(grey(dim)).toBeLessThan(grey(plain) * 0.6);
  expect(green[0]).toBeLessThan(2);
  expect(green[1]).toBeGreaterThan(100);
});

test('a floor with a soft edge fades inwards; tiles of an export meet without seams', async ({
  page,
}) => {
  await map(page, 10, 10);
  const white = { texture: { builtin: 'floor-flagstone' } };
  await dispatch(page, 'pattern.add', { id: 'f', shape: rect(1, 1, 8, 8), ...white });
  const places = [
    [1.1, 5, 0.05],
    [2, 5, 0.1],
    [3.2, 5, 0.1],
    [5, 5, 0.1],
    [0.5, 5, 0.1],
  ] as const;
  const hard = await colors(page, places);
  const ground = grey(hard[4] ?? [0, 0, 0]);
  const share = (c: [number, number, number][], i: number) =>
    (grey(c[i] ?? [0, 0, 0]) - ground) / (grey(hard[i] ?? [0, 0, 0]) - ground);
  await command(page, 'pattern.setStyle', { id: 'f', edge: { width: 2 } });
  const soft = await colors(page, places);
  expect(share(soft, 0)).toBeLessThan(0.12);
  expect(Math.abs(share(soft, 1) - 0.5)).toBeLessThan(0.06);
  expect(share(soft, 2)).toBeGreaterThan(0.97);
  expect(share(soft, 3)).toBeGreaterThan(0.97);
  await command(page, 'pattern.setStyle', { id: 'f', edge: { width: 2, invert: true } });
  const edge = await colors(page, places);
  expect(share(edge, 0)).toBeGreaterThan(0.88);
  expect(Math.abs(share(edge, 3))).toBeLessThan(0.03);
  expect(Math.abs(grey(edge[4] ?? [0, 0, 0]) - ground)).toBeLessThan(0.5); // nothing outside
});

test('a path narrows to a point, starts elsewhere in its texture and can be mirrored', async ({
  page,
}) => {
  await map(page, 12, 6);
  const line = {
    points: [
      { x: 1, y: 3 },
      { x: 11, y: 3 },
    ],
    width: 2,
    texture: { builtin: 'path-cobble' },
  };
  await dispatch(page, 'path.draw', { id: 'p', ...line });
  const near = [
    [1.5, 2.3, 0.1],
    [1.5, 3, 0.05],
    [6, 2.3, 0.1],
  ] as const;
  const blunt = await colors(page, near);
  const [ground] = await colors(page, [[6, 0.5, 0.2]]);
  if (!ground) throw new Error('no ground');
  await command(page, 'path.update', { id: 'p', taperStart: 4 });
  const pointed = await colors(page, near);
  const same = (a?: [number, number, number], b?: [number, number, number]) =>
    Math.max(...[0, 1, 2].map((k) => Math.abs((a?.[k] ?? 0) - (b?.[k] ?? 999))));
  // Half a cell in, the path is a quarter of a cell wide: bare ground beside it, path in its middle.
  expect(same(blunt[0], ground)).toBeGreaterThan(10);
  expect(same(pointed[0], ground)).toBeLessThan(1);
  expect(same(pointed[1], ground)).toBeGreaterThan(5);
  expect(same(pointed[2], blunt[2])).toBeLessThan(1);
  const strip = [0, 1, 2, 3, 4, 5].map((i) => [6 + i * 0.1, 2.4, 0.05] as const);
  const before = await colors(page, strip);
  await command(page, 'path.update', { id: 'p', offset: 0.3 });
  const shifted = await colors(page, strip);
  expect(Math.max(...strip.map((_, i) => same(before[i], shifted[i])))).toBeGreaterThan(8);
  await command(page, 'path.update', { id: 'p', offset: 0, flip: true });
  // Mirrored across the line y = 3: 2.4 now shows what 3.6 showed.
  const below = strip.map(([x, , h]) => [x, 3.6, h] as const);
  await command(page, 'path.update', { id: 'p', flip: false });
  const other = await colors(page, below);
  await command(page, 'path.update', { id: 'p', flip: true });
  const mirrored = await colors(page, strip);
  expect(Math.max(...strip.map((_, i) => same(mirrored[i], other[i])))).toBeLessThan(6);
});

test('the panels change colours and edges, one undo step each, for several at once', async ({
  page,
}) => {
  await map(page, 16, 8);
  await dispatch(page, 'pattern.add', { id: 'a', shape: rect(8, 1, 2, 2) });
  await dispatch(page, 'pattern.add', { id: 'b', shape: rect(8, 5, 2, 2) });
  await page.evaluate(() => window.__lumencarta?.controller?.fit());
  await page.getByTestId('tool-select').click();
  for (const [x, y, shift] of [
    [9, 2, false],
    [9, 6, true],
  ] as const) {
    const p = await mapPoint(page, x, y);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Shift');
  }
  const state = () =>
    page.evaluate(() => {
      const doc = window.__lumencarta?.controller?.session.document;
      return {
        steps: doc?.history.undoSteps.length ?? 0,
        floors: (doc?.state.floors[0]?.layers[0]?.elements ?? []).map(
          (e): Record<string, unknown> => ({ ...e }),
        ),
      };
    });
  const start = (await state()).steps;
  await page.getByTestId('floor-edge').check();
  await page.getByTestId('floor-colors').getByText('Colours', { exact: true }).click();
  await page.getByTestId('floor-colors-hue').fill('90');
  await page.getByTestId('floor-colors-tint').fill('#3c6eb4');
  let now = await state();
  expect(now.steps).toBe(start + 3);
  for (const f of now.floors)
    expect(f).toMatchObject({ edge: { width: 1 }, color: { tint: '3c6eb4', adjust: { hue: 90 } } });
  await page.getByTestId('floor-colors-reset').click();
  now = await state();
  for (const f of now.floors) expect(f).not.toHaveProperty('color');
});

test('picked colours are used for new elements until another texture is chosen', async ({
  page,
}) => {
  await map(page, 16, 8);
  const color = { tint: '3c6eb4', adjust: { contrast: 0.2 } };
  await dispatch(page, 'pattern.add', {
    id: 'a',
    shape: rect(6, 1, 2, 2),
    color,
    edge: { width: 0.5 },
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
    window.__lumencarta?.controller?.setTool('pick');
  });
  const at = await mapPoint(page, 7, 2);
  await page.mouse.click(at.x, at.y);
  await expect(page.getByTestId('drop-colors')).toBeVisible();
  const draw = async (x: number) => {
    const a = await mapPoint(page, x, 4);
    const b = await mapPoint(page, x + 1, 5);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up();
    return page.evaluate((): Record<string, unknown> => ({
      ...window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.at(
        -1,
      ),
    }));
  };
  expect(await draw(6)).toMatchObject({ color, edge: { width: 0.5 } });
  await page.getByTestId('drop-colors').click();
  await expect(page.getByTestId('drop-colors')).toBeHidden();
  const plain = await draw(9);
  expect(plain).not.toHaveProperty('color');
  expect(plain).not.toHaveProperty('edge');
});

test('tiled export of colours, soft edges and pointed paths gives the one-pass image', async ({
  page,
}) => {
  await map(page, 10, 8);
  // Coloured terrain and gradients (phase 18).
  await dispatch(page, 'terrain.setSlot', {
    slot: 1,
    texture: { builtin: 'terrain-grass' },
    color: { adjust: { hue: -40, saturation: -0.2 } },
  });
  await dispatch(page, 'pattern.add', {
    shape: rect(6.5, 0.5, 3, 3),
    color: {
      gradient: [
        { at: 0, color: '203040' },
        { at: 1, color: 'f0e8c0' },
      ],
    },
  });
  await dispatch(page, 'room.add', {
    shape: rect(1, 1, 5, 4),
    wallColor: { tint: 'c8a070' },
    floorColor: { adjust: { hue: 40 } },
  });
  await dispatch(page, 'pattern.add', {
    shape: { type: 'ellipse', cx: 6, cy: 5, rx: 3.2, ry: 2.4 },
    color: { tint: '70c070' },
    edge: { width: 1.2, smoothness: 1 },
  });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 0.5, y: 7.5 },
      { x: 5, y: 3 },
      { x: 9.5, y: 7 },
    ],
    width: 1,
    taperStart: 2,
    taperEnd: 3,
    smoothness: 0.4,
    offset: 0.3,
    flip: true,
  });
  await dispatch(page, 'asset.place', object('cushion', 8 * 256, { y: 2 * 256, tint: '3c6eb4' }));
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
    const run = async (maxTile: number) => {
      await c.exportMap({
        path: 'a.png',
        format: 'png',
        pixelsPerGrid: 100,
        grid: false,
        floorId: null,
        maxTile,
      });
      if (!sink.last) throw new Error('no export');
      return sink.last.rgba.slice();
    };
    const whole = await run(4096);
    const tiles = await run(256);
    let worst = 0;
    let differing = 0;
    for (let i = 0; i < whole.length; i++) {
      const d = Math.abs((whole[i] ?? 0) - (tiles[i] ?? 0));
      worst = Math.max(worst, d);
      if (d > 2) differing++;
    }
    return { worst, differing, size: [whole.length, tiles.length] };
  });
  expect(result.size[0]).toBe(result.size[1]);
  expect(result.worst, `${String(result.differing)} values differ by more than 2`).toBeLessThan(3);
});
