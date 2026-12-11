import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// UI-25 (Q-140): see-through objects; their drop shadow fades with them.

/** The map background (MAP_BACKGROUND, 0x232833). */
const BG = [0x23, 0x28, 0x33];

async function mapCommand(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

/** Exports at `ppg` px per cell without grid and returns the RGB at the given cells. */
async function exportCells(page: Page, cells: readonly [number, number][], ppg = 64) {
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

const near = (actual: number[] | undefined, expected: number[], label: string) => {
  for (const [k, e] of expected.entries())
    expect(
      Math.abs((actual?.[k] ?? -1) - e),
      `${label}: rgb ${String(actual)}, expected ${expected.map((v) => v.toFixed(1)).join(',')}`,
    ).toBeLessThanOrEqual(2);
};

async function scene(page: Page): Promise<void> {
  await openEditor(page);
  await mapCommand(page, 'map.setProperties', { widthCells: 16, heightCells: 10 });
  // A hard shadow half a cell to the right, so its pixels can be measured.
  await mapCommand(page, 'map.setShadowStyle', {
    objects: { direction: 0, distance: 0.5, softness: 0, strength: 0.6 },
    walls: { enabled: false },
  });
  const crate = (x: number, y: number, opacity?: number) =>
    dispatch(page, 'asset.place', {
      pack: 'mini0001',
      path: 'textures/objects/crate_1x1.png',
      x: x * 256,
      y: y * 256,
      ...(opacity !== undefined && { opacity }),
    });
  await crate(3, 3); // opaque
  await crate(3, 7, 0.5);
  await crate(8, 5, 0.2);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  await settled(page);
}

test('a half see-through object mixes half with what is below; its shadow is half as dark', async ({
  page,
}) => {
  await scene(page);
  // Each crate covers cells 2.5–3.5; its shadow lies half a cell to the right (3.0–4.0), so the
  // left quarter of a crate has no shadow under it and 3.75 is shadow beside the crate.
  const [opaque, half, shadow, halfShadow, under] = await exportCells(page, [
    [2.75, 3], // the opaque crate, no shadow under it
    [2.75, 7], // the 50 % crate, no shadow under it
    [3.75, 3], // the opaque crate's shadow beside it
    [3.75, 7], // the 50 % crate's shadow
    [3.25, 7], // the 50 % crate over its own (fainter) shadow
  ]);
  if (!opaque) throw new Error('no pixel');
  near(
    half,
    opaque.map((c, k) => 0.5 * c + 0.5 * (BG[k] ?? 0)),
    '50 % crate',
  );
  near(
    shadow,
    BG.map((c) => c * (1 - 0.6)),
    'shadow of the opaque crate',
  );
  near(
    halfShadow,
    BG.map((c) => c * (1 - 0.6 * 0.5)),
    'shadow of the 50 % crate',
  );
  // A see-through object shows its own shadow through itself.
  const crateAt = await exportCells(page, [[3.25, 3]]);
  near(
    under,
    (crateAt[0] ?? []).map((c, k) => 0.5 * c + 0.5 * (BG[k] ?? 0) * (1 - 0.3)),
    '50 % crate over its shadow',
  );
});

test('objects at 100, 50 and 20 % with their shadows', async ({ page }) => {
  await scene(page);
  await expect(page.locator('canvas')).toHaveScreenshot('opacity.png');
});
