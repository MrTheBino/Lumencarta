import { expect, test, type Page } from '@playwright/test';
import { dispatch, mapPoint, openEditor, settled } from './scenes';

const crate = { pack: 'mini0001', path: 'textures/objects/crate_1x1.png' };

async function command(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

async function scene(page: Page) {
  await openEditor(page);
  await command(page, 'map.setProperties', { widthCells: 16, heightCells: 10 });
  await dispatch(page, 'asset.place', {
    id: 'crate',
    ...crate,
    x: 5 * 256,
    y: 2 * 256,
    rotation: 30,
    scale: 0.8,
    tint: '6b3834',
    opacity: 0.6,
    shadow: 'none',
    height: 2,
  });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await page.keyboard.press('Control+l'); // the layer bar covers the lower right corner
  await settled(page);
}

const ui = (page: Page, key: string) =>
  page.evaluate((k) => (window.__lumencarta?.ui as unknown as Record<string, unknown>)[k], key);
const objects = (page: Page) =>
  page.evaluate(() =>
    (
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements ?? []
    ).flatMap((e): Record<string, unknown>[] => (e.kind === 'asset' ? [{ ...e }] : [])),
  );
async function click(page: Page, x: number, y: number) {
  const p = await mapPoint(page, x, y);
  await page.mouse.click(p.x, p.y);
}

test('a picked object is placed with every click until Escape', async ({ page }) => {
  await scene(page);
  const [original] = await objects(page);
  await page.keyboard.press('j');
  await click(page, 5, 2);
  const a = await mapPoint(page, 8, 4);
  await page.mouse.move(a.x, a.y);
  // It hangs on the pointer, but is not part of the map.
  expect(await objects(page)).toHaveLength(1);
  await click(page, 8, 4);
  await click(page, 11, 7);
  const all = await objects(page);
  expect(all).toHaveLength(3);
  for (const [i, x, y] of [
    [1, 8, 4],
    [2, 11, 7],
  ] as const)
    expect(all[i]).toEqual({ ...original, id: all[i]?.['id'], x: x * 256, y: y * 256 });
  // One undo step each; undoing keeps the picked object on the pointer.
  await page.keyboard.press('Control+z');
  expect(await objects(page)).toHaveLength(2);
  await page.keyboard.press('Escape');
  expect(await ui(page, 'stamping')).toBe(false);
  expect(await ui(page, 'tool')).toBe('pick');
  await click(page, 13, 8); // nothing there to pick, nothing placed
  expect(await objects(page)).toHaveLength(2);
  await page.keyboard.press('Escape');
  expect(await ui(page, 'tool')).toBe('navigate');
});

test('other elements hand their look to their tool', async ({ page }) => {
  await scene(page);
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 10, y: 1, width: 4, height: 3 },
    wall: { builtin: 'wall-wood' },
    floor: { builtin: 'floor-wood' },
  });
  await dispatch(page, 'window.place', { near: { x: 12, y: 1 } });
  await dispatch(page, 'path.draw', {
    points: [
      { x: 4, y: 5 },
      { x: 8, y: 5 },
    ],
    texture: { builtin: 'path-trail' },
    fadeEnd: 1.5,
    softEdge: 0.4,
  });
  await dispatch(page, 'pattern.add', {
    shape: { type: 'rectangle', x: 10, y: 6, width: 3, height: 2 },
    texture: { builtin: 'floor-flagstone' },
  });
  await dispatch(page, 'light.add', {
    x: 5 * 256,
    y: 8 * 256,
    range: 2.5,
    color: '80beff',
    intensity: 1.4,
  });
  await dispatch(page, 'roof.add', {
    shape: { type: 'rectangle', x: 7, y: 7, width: 2, height: 2 },
    form: 'gable',
    pitch: 50,
  });
  const picks: [number, number, string, Record<string, unknown>][] = [
    [11, 3, 'room', { wallStyle: { builtin: 'wall-wood' }, floorStyle: { builtin: 'floor-wood' } }],
    [12, 1, 'window', {}],
    [6, 5, 'path', { pathFadeEnd: 1.5, pathFadeStart: 0, pathSoftEdge: 0.4 }],
    [11, 7, 'floor', { patternStyle: { builtin: 'floor-flagstone' }, floorErase: false }],
    [8, 8, 'roof', { roofForm: 'gable', roofPitch: 50 }],
    [5, 8, 'light', {}],
  ];
  for (const [x, y, tool, values] of picks) {
    await page.evaluate(() => window.__lumencarta?.controller?.setTool('pick'));
    await click(page, x, y);
    expect(await ui(page, 'tool'), `picked at ${String(x)}, ${String(y)}`).toBe(tool);
    for (const [key, value] of Object.entries(values))
      expect(await ui(page, key), key).toEqual(value);
  }
  expect(await ui(page, 'lightStyle')).toMatchObject({
    range: 2.5,
    color: '80beff',
    intensity: 1.4,
  });
});

test('select similar takes everything on the floor that looks the same', async ({ page }) => {
  await scene(page);
  for (const [id, x, more] of [
    ['same', 8, { tint: '6b3834' }],
    ['plain', 11, {}],
  ] as const)
    await dispatch(page, 'asset.place', { id, ...crate, x: x * 256, y: 6 * 256, ...more });
  await page.keyboard.press('e');
  await click(page, 5, 2);
  const selected = () =>
    page.evaluate(() =>
      window.__lumencarta?.controller
        ?.selected()
        .map((e) => e.id)
        .sort(),
    );
  await page.getByTestId('selection-similar').click();
  expect(await selected()).toEqual(['crate', 'same']);
  await page.keyboard.press('Escape');
  await click(page, 11, 6);
  await page.keyboard.press('y');
  expect(await selected()).toEqual(['plain']);
});
