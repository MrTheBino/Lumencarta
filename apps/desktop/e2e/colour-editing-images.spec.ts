import { expect, test, type Page } from '@playwright/test';
import { dispatch, expectPanelScreenshot, mapPoint, openEditor, settled } from './scenes';

// Reference images of phase 17: what a colour, an edge and a pointed path look like.

async function command(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}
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
}
async function canvas(page: Page, name: string) {
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
    window.__lumencarta?.controller?.toggleGrid();
  });
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot(name);
}

test('objects: a tinted colourable part, whole images, changed colours', async ({ page }) => {
  await map(page, 9, 6);
  const object = (name: string, x: number, y: number, more: object = {}) =>
    dispatch(page, 'asset.place', {
      pack: 'color001',
      path: `textures/objects/${name}_1x1.png`,
      x: x * 256,
      y: y * 256,
      scale: 1.6,
      ...more,
    });
  // Top: a red cushion in a wooden frame. Bottom: a brown box without a colourable part.
  await object('cushion', 1.5, 1.5);
  await object('cushion', 4.5, 1.5, { tint: '3c6eb4' });
  await object('cushion', 7.5, 1.5, { tint: '3c6eb4', adjust: { brightness: -0.4 } });
  await object('box', 1.5, 4.5, { tint: '3c6eb4' });
  await object('box', 4.5, 4.5, { tint: '3c6eb4', tintMode: 'multiply' });
  await object('box', 7.5, 4.5, { adjust: { hue: 120, saturation: 0.5 } });
  await canvas(page, 'colors-objects.png');
});

test('rooms, walls, doors, paths and floors in other colours', async ({ page }) => {
  await map(page, 14, 9);
  const both = async (y: number, colors: boolean) => {
    const wall = colors ? { tint: 'd8a060' } : null;
    const floor = colors ? { adjust: { hue: 60, saturation: 0.4 } } : null;
    await dispatch(page, 'room.add', {
      shape: rect(0.5, y, 4, 3),
      wallColor: wall,
      floorColor: floor,
    });
    await dispatch(page, 'door.place', {
      near: { x: 2.5, y: y + 3 },
      color: colors ? { tint: '4060c0', tintMode: 'recolor' } : null,
    });
    await dispatch(page, 'wall.draw', {
      points: [
        { x: 5.5, y },
        { x: 5.5, y: y + 3 },
      ],
      color: wall,
    });
    await dispatch(page, 'path.draw', {
      points: [
        { x: 7, y },
        { x: 7.6, y: y + 1.5 },
        { x: 7, y: y + 3 },
      ],
      width: 1,
      texture: { builtin: 'path-cobble' },
      color: colors ? { adjust: { brightness: -0.3, contrast: 0.4 } } : null,
    });
    await dispatch(page, 'pattern.add', {
      shape: rect(9, y, 4, 3),
      texture: { builtin: 'floor-wood' },
      color: colors ? { tint: '9fb8d8' } : null,
    });
  };
  await both(0.75, false);
  await both(5, true);
  await canvas(page, 'colors-surfaces.png');
});

test('painted floors: hard, soft, rounded, only the edge, around a hole', async ({ page }) => {
  await map(page, 12, 8);
  const floor = (x: number, y: number, edge: object | null) =>
    dispatch(page, 'pattern.add', { shape: rect(x, y, 3, 3), edge });
  await floor(0.5, 0.5, null);
  await floor(4.5, 0.5, { width: 1 });
  await floor(8.5, 0.5, { width: 1.5, smoothness: 1 });
  await floor(0.5, 4.5, { width: 1, invert: true });
  await dispatch(page, 'pattern.add', {
    id: 'ring',
    shape: { type: 'ellipse', cx: 7.5, cy: 6, rx: 3.5, ry: 1.7 },
    edge: { width: 0.5 },
  });
  await dispatch(page, 'pattern.subtract', {
    shape: { type: 'ellipse', cx: 7.5, cy: 6, rx: 1.2, ry: 0.6 },
  });
  await canvas(page, 'floor-edges.png');
});

test('paths, close up: points, straight pieces, a mirrored texture', async ({ page }) => {
  await map(page, 8, 6);
  const path = (y: number, more: object) =>
    dispatch(page, 'path.draw', {
      points: [
        { x: 0.5, y: y + 0.6 },
        { x: 4, y: y - 0.4 },
        { x: 7.5, y: y + 0.6 },
      ],
      width: 0.8,
      texture: { builtin: 'path-cobble' },
      ...more,
    });
  await path(0.8, { taperStart: 2, taperEnd: 4 });
  await path(2.2, { smoothness: 0 });
  await path(3.6, { smoothness: 0.4 });
  await path(5, { flip: true, offset: 0.3, taperEnd: 1.5, softEdge: 0.4 });
  await canvas(page, 'path-looks.png');
});

test('the panel of several objects: align, spread, colours', async ({ page }) => {
  await map(page, 12, 8);
  for (const [x, y] of [
    [6, 2],
    [8, 4],
    [10, 5],
  ] as const)
    await dispatch(page, 'asset.place', {
      pack: 'color001',
      path: 'textures/objects/cushion_1x1.png',
      x: x * 256,
      y: y * 256,
      tint: '3c6eb4',
    });
  await page.evaluate(() => window.__lumencarta?.controller?.fit());
  await page.getByTestId('tool-select').click();
  for (const [x, y] of [
    [6, 2],
    [8, 4],
    [10, 5],
  ] as const) {
    const p = await mapPoint(page, x, y);
    await page.keyboard.down('Shift');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Shift');
  }
  await expectPanelScreenshot(page.getByTestId('selection-panel'), 'select-several-panel.png');
});
