import { gradeColor, LOOK_PRESETS, type Look } from '@lumencarta/core';
import { expect, test, type Page } from '@playwright/test';
import { buildPortalScene, dispatch, openEditor, settled } from './scenes';

// Phase 13 (ADR-0021): the grading shader does what gradeColor defines.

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

interface Samples {
  width: number;
  height: number;
  /** Sampled pixels: x, y, r, g, b each. */
  pixels: number[];
}

/** Exports the map and returns a grid of sample pixels (sending the whole image is slow). */
async function exportSamples(page: Page): Promise<Samples> {
  return page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const sink = c.exportSink as unknown as {
      last: { width: number; height: number; rgba: Uint8Array } | null;
    };
    const ok = await c.exportMap({
      path: 'map.png',
      format: 'png',
      pixelsPerGrid: 24,
      grid: false,
      floorId: null,
      maxTile: 4096,
    });
    const image = sink.last;
    if (!ok || !image) throw new Error('export failed');
    const pixels: number[] = [];
    for (let y = 2; y < image.height; y += 29)
      for (let x = 3; x < image.width; x += 31) {
        const i = (y * image.width + x) * 4;
        pixels.push(x, y, image.rgba[i] ?? 0, image.rgba[i + 1] ?? 0, image.rgba[i + 2] ?? 0);
      }
    return { width: image.width, height: image.height, pixels };
  });
}

test('the exported image is the ungraded image graded by gradeColor, pixel by pixel', async ({
  page,
}) => {
  await openEditor(page);
  await buildPortalScene(page); // rooms, walls, doors: many colours
  await dispatch(page, 'light.add', { x: 1500, y: 1100, range: 4, color: 'ffb060' });
  await mapCommand(page, 'map.setLighting', { ambient: '6a6a7a' });
  await settled(page);
  const plain = await exportSamples(page);
  const look: Look = { ...LOOK_PRESETS.gloom, glow: { strength: 0, size: 1 } };
  await mapCommand(page, 'map.setLook', { preset: 'gloom', glow: { strength: 0 } });
  await settled(page);
  const graded = await exportSamples(page);
  expect([graded.width, graded.height]).toEqual([plain.width, plain.height]);
  let worst = 0;
  let samples = 0;
  for (let i = 0; i < plain.pixels.length; i += 5) {
    const [x = 0, y = 0, r = 0, g = 0, b = 0] = plain.pixels.slice(i, i + 5);
    const expected = gradeColor(
      [r / 255, g / 255, b / 255],
      look,
      { x: (x + 0.5) / plain.width, y: (y + 0.5) / plain.height },
      plain.width / plain.height,
    );
    for (let k = 0; k < 3; k++)
      worst = Math.max(worst, Math.abs((graded.pixels[i + 2 + k] ?? 0) - (expected[k] ?? 0) * 255));
    samples++;
  }
  expect(samples).toBeGreaterThan(300);
  // 8-bit rounding of the plain image, the graded one and the GPU's arithmetic.
  expect(worst).toBeLessThanOrEqual(3);
});
