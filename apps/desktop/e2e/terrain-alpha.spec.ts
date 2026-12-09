import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Regression (found by comparing with DungeonDraft's export, dungeondraft-terrain.md): pack terrain
// textures with low alpha were drawn premultiplied, i.e. far too dark. DungeonDraft draws their
// colours as stored.
test('terrain textures are drawn with their stored colours, ignoring alpha', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 2, heightCells: 2 },
    }),
  );
  await dispatch(page, 'terrain.setSlot', {
    slot: 2,
    texture: { pack: 'mini0001', path: 'textures/terrain/grass.png' },
  });
  await dispatch(page, 'terrain.fill', {
    slot: 2,
    shape: { type: 'rectangle', x: 0, y: 0, width: 2, height: 2 },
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
    // Pixel (148, 168): inside a 64 px texture tile (at 84, 104 of the third tile row/col), off its
    // border and diagonal lines, and in the fully filled interior of the map.
    const i = (168 * img.width + 148) * 4;
    return Array.from(img.rgba.slice(i, i + 3));
  });
  for (const [k, expected] of [90, 160, 60].entries())
    expect(Math.abs((rgb[k] ?? 0) - expected), `rgb ${String(rgb)}`).toBeLessThanOrEqual(2);
});
