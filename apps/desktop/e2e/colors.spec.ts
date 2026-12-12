import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

/** Exports the map at 256 px per cell and returns the colours at map pixels. */
async function pixels(page: Page, points: readonly (readonly [number, number])[]) {
  await settled(page);
  return page.evaluate(async (at) => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as { last: { width: number; rgba: Uint8Array } | null };
    await c.exportMap({
      path: 'a.png',
      format: 'png',
      pixelsPerGrid: 256,
      grid: false,
      floorId: null,
    });
    const img = sink.last;
    if (!img) throw new Error('no export');
    return at.map(([x, y]) => {
      const i = (y * img.width + x) * 4;
      return Array.from(img.rgba.slice(i, i + 3));
    });
  }, points);
}

/** Every channel within 2 of 255: the export's own rounding. */
function expectRgb(actual: number[] | undefined, expected: readonly number[]): void {
  const worst = Math.max(...expected.map((e, k) => Math.abs((actual?.[k] ?? 999) - e)));
  expect(worst, `rgb ${String(actual)}, expected ${expected.join(',')}`).toBeLessThanOrEqual(2);
}

/** Runs a command that belongs to no layer. */
async function command(page: Page, type: string, params: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ([t, p]) => {
      const result = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!result?.ok) throw new Error(result ? result.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

async function smallMap(page: Page): Promise<void> {
  await openEditor(page, '&colorpack');
  await command(page, 'map.setProperties', { widthCells: 4, heightCells: 2 });
  await command(page, 'map.setShadowStyle', {
    objects: { enabled: false },
    walls: { enabled: false },
  });
}

const object = (name: string, x: number, more: Record<string, unknown> = {}) => ({
  pack: 'color001',
  path: `textures/objects/${name}_1x1.png`,
  x,
  y: 256,
  ...more,
});

// Regression: the tint coloured the whole object, also the wooden frame of a red cushion.
test('a tint takes only the colourable part of a colourable object', async ({ page }) => {
  await smallMap(page);
  await dispatch(page, 'asset.place', object('cushion', 256, { tint: '3c6eb4' }));
  await dispatch(page, 'asset.place', object('box', 768, { tint: '3c6eb4' }));
  const [frame, left, right, box] = await pixels(page, [
    [148, 256],
    [220, 250],
    [290, 250],
    [740, 300],
  ]);
  expectRgb(frame, [140, 92, 50]);
  expectRgb(
    left,
    [0x3c, 0x6e, 0xb4].map((t) => (120 * t) / 255),
  );
  expectRgb(
    right,
    [0x3c, 0x6e, 0xb4].map((t) => (220 * t) / 255),
  );
  // Not colourable: its whole image takes the tint, as before (Q-154).
  expectRgb(
    box,
    [0x3c, 0x6e, 0xb4].map((t) => (150 * t) / 255),
  );
});

// Regression: a duplicate lost the opacity and the height of its original.
test('a duplicate has every value of its original', async ({ page }) => {
  await smallMap(page);
  await dispatch(page, 'asset.place', {
    id: 'a',
    ...object('cushion', 256, {
      rotation: 30,
      scale: 0.5,
      mirror: true,
      tint: '3c6eb4',
      shadow: { strength: 0.2 },
      blocksLight: true,
      height: 3,
      opacity: 0.5,
    }),
  });
  const [original, copy] = await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    c?.select(['a']);
    c?.duplicateSelection();
    const all = c?.session.document.state.floors[0]?.layers[0]?.elements ?? [];
    return all.map((e): Record<string, unknown> => ({ ...e }));
  });
  expect(copy).toEqual({ ...original, id: copy?.['id'], x: 256 + 128, y: 256 + 128 });
  expect(copy?.['id']).not.toBe('a');
});

test('recoloured copies are shared and freed when nothing draws them', async ({ page }) => {
  await smallMap(page);
  const copies = () =>
    page.evaluate(() => window.__lumencarta?.controller?.textures?.coloredCopies);
  for (const [i, tint] of ['3c6eb4', '3c6eb4', 'b43c3c'].entries())
    await dispatch(page, 'asset.place', {
      id: `c${String(i)}`,
      ...object('cushion', 256, { tint }),
    });
  await settled(page);
  expect(await copies()).toBe(2);
  // Many colours in a row: unused copies do not pile up.
  for (let i = 0; i < 50; i++)
    await command(page, 'asset.update', {
      assets: [{ id: 'c0', tint: `0000${(i + 16).toString(16)}` }],
    });
  await settled(page);
  expect(await copies()).toBeLessThanOrEqual(2 + 1 + 32);
});
