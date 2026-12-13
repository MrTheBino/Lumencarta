import { expect, test } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 12 (P12-06, ADR-0020): a map with floors exported as one Foundry scene package.

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

test('the scene package: scene.json, the lowest floor opaque, the upper transparent where empty', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { widthCells: 12, heightCells: 8 },
    }),
  );
  await dispatch(page, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
  await dispatch(page, 'room.add', { shape: rect(1, 1, 8, 5) }); // ground floor (active layer)
  await dispatch(page, 'connection.add', { x: 6, y: 2, width: 1, height: 3, toFloor: 'up' });
  await page.evaluate(() => {
    window.__lumencarta?.controller?.setActiveLayer('up-main');
  });
  await dispatch(page, 'room.add', { shape: rect(1, 1, 8, 5) });
  await dispatch(page, 'opening.add', { shape: rect(6, 2, 1, 3) });
  await settled(page);
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const done = await c.exportFoundryScene({ path: 'tower.lcscene', pixelsPerGrid: 32 });
    const sink = c.exportSink as unknown as {
      packages: Map<
        string,
        {
          plan: { path: string; type: string; bytes?: Uint8Array }[];
          images: Map<string, { format: string; width: number; rgba: Uint8Array }>;
        }
      >;
    };
    const pkg = sink.packages.get('tower.lcscene');
    if (!done || !pkg) throw new Error('no package');
    const json = pkg.plan[0]?.bytes;
    const scene = JSON.parse(new TextDecoder().decode(json)) as {
      format: string;
      scene: { levels: { name: string }[]; regions: { behaviors: { type: string }[] }[] };
    };
    const alpha = (path: string, cx: number, cy: number) => {
      const img = pkg.images.get(path);
      if (!img) return -1;
      return img.rgba[((cy * 32 + 16) * img.width + (cx * 32 + 16)) * 4 + 3] ?? -1;
    };
    return {
      paths: pkg.plan.map((f) => f.path),
      formats: [...pkg.images].map(([p, i]) => [p, i.format]),
      format: scene.format,
      levels: scene.scene.levels.map((l) => l.name),
      behaviors: scene.scene.regions.map((r) => r.behaviors[0]?.type),
      ground: [alpha('levels/0.webp', 0, 0), alpha('levels/0.webp', 3, 3)],
      upper: [
        alpha('levels/1.webp', 0, 0),
        alpha('levels/1.webp', 3, 3),
        alpha('levels/1.webp', 6, 3),
      ],
    };
  });
  expect(result.paths).toEqual(['scene.json', 'levels/0.webp', 'levels/1.webp']);
  expect(result.formats).toEqual([
    ['levels/0.webp', 'webp'],
    ['levels/1.webp', 'webp-alpha'],
  ]);
  expect(result.format).toBe('lumencarta-scene');
  expect(result.levels).toEqual(['Ground floor', 'Upper floor']);
  expect(result.behaviors).toEqual(['changeLevel', 'defineSurface', 'defineSurface']); // stairs, floor, ceiling
  expect(result.ground).toEqual([255, 255]); // the lowest floor: opaque everywhere
  // The upper floor: transparent outside its room and in the stairwell, opaque on its floor.
  expect(result.upper).toEqual([0, 255, 0]);
});
