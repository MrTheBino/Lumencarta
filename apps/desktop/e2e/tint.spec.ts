import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Regression (found by comparing with DungeonDraft, dungeondraft-objects.md): DungeonDraft tints an
// object as red channel × tint colour in every channel; per-channel multiply was wrong.
test('a tinted object is drawn as red × tint in every channel', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 2, heightCells: 2 },
    }),
  );
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setShadowStyle',
      params: { objects: { enabled: false }, walls: { enabled: false } },
    }),
  );
  // The crate image is 256 px, colour (196, 140, 72) inside its border.
  await dispatch(page, 'asset.place', {
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 256,
    y: 256,
    tint: '6b3834',
  });
  await settled(page);
  const rgb = await page.evaluate(async () => {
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
    // (180, 300): inside the crate, off its border and its diagonal.
    const i = (300 * img.width + 180) * 4;
    return Array.from(img.rgba.slice(i, i + 3));
  });
  const expected = [0x6b, 0x38, 0x34].map((t) => (196 * t) / 255);
  for (const [k, e] of expected.entries())
    expect(
      Math.abs((rgb[k] ?? 0) - e),
      `rgb ${String(rgb)}, expected ${expected.map(Math.round).join(',')}`,
    ).toBeLessThanOrEqual(2);
});
