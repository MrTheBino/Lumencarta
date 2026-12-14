import { expect, test } from '@playwright/test';
import { dispatch, menu, openEditor, settled } from './scenes';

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

test('floors exported one by one: a scene or an image for each, or one floor alone', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper: floor' });
  await dispatch(page, 'room.add', { shape: rect(1, 1, 8, 5) });
  await dispatch(page, 'connection.add', { x: 6, y: 2, width: 1, height: 3, toFloor: 'up' });
  await dispatch(page, 'room.add', { layerId: 'up-main', shape: rect(1, 1, 8, 5) });
  await settled(page);
  const panel = page.getByTestId('export-panel');
  const open = async (format: string) => {
    await menu(page, 'file.export');
    await page.getByTestId('export-format').selectOption(format);
    await page.getByTestId('export-image-size').selectOption('2048');
  };
  const run = async () => {
    await panel.getByRole('button', { name: 'Export…' }).click();
    await expect(panel).toBeHidden();
  };
  /** The scenes written so far: file, levels and regions of each; then the sink is emptied. */
  const scenes = () =>
    page.evaluate(() => {
      const sink = window.__lumencarta?.controller?.exportSink as unknown as {
        packages: Map<
          string,
          { plan: { bytes?: Uint8Array }[]; images: Map<string, { format: string }> }
        >;
      };
      const out = [...sink.packages].map(([path, p]) => {
        const file = JSON.parse(new TextDecoder().decode(p.plan[0]?.bytes)) as {
          scene: { name: string; levels: { name: string }[]; regions: { name: string }[] };
        };
        return {
          path,
          name: file.scene.name,
          levels: file.scene.levels.map((l) => l.name),
          regions: file.scene.regions.length,
          images: [...p.images.values()].map((i) => i.format),
        };
      });
      sink.packages.clear();
      return out;
    });
  const map = 'Untitled map';

  await open('lcscene');
  await run(); // as before: one scene with both
  expect((await scenes()).map((s) => [s.path, s.levels.length])).toEqual([[`${map}.lcscene`, 2]]);

  await open('lcscene');
  await page.getByTestId('export-scene-floors').selectOption('each');
  await run();
  const own = (path: string, name: string) => ({
    path: `${map} – ${path}.lcscene`,
    name: `${map} – ${name}`,
    levels: [name],
    regions: 0, // no stairs to nowhere, nothing above to fade
    images: ['webp'], // the only level is opaque
  });
  expect(await scenes()).toEqual([
    own('1 Ground floor', 'Ground floor'),
    own('2 Upper floor', 'Upper: floor'),
  ]);
  await expect(page.getByText('Exported 2 floors to files of their own')).toBeVisible();

  await open('lcscene');
  await page.getByTestId('export-scene-floors').selectOption('up');
  await run();
  expect(await scenes()).toEqual([{ ...own('', 'Upper: floor'), path: `${map}.lcscene` }]);

  await open('png');
  await page.getByTestId('export-floor').selectOption('each');
  await run();
  const images = await page.evaluate(() => {
    const sink = window.__lumencarta?.controller?.exportSink as unknown as {
      all: Map<string, unknown>;
    };
    return [...sink.all.keys()];
  });
  expect(images).toEqual([`${map} – 1 Ground floor.png`, `${map} – 2 Upper floor.png`]);
});

test('a floor with objects only fades in Foundry: the ceiling knows the size of their images (Q-180)', async ({
  page,
}) => {
  await openEditor(page);
  await dispatch(page, 'floor.add', { id: 'up', layerId: 'up-main', name: 'Upper floor' });
  // On the floor that is not shown: only the export itself loads the image.
  await dispatch(page, 'asset.place', {
    layerId: 'up-main',
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 5 * 256,
    y: 3 * 256,
    shadow: 'none',
  });
  await settled(page);
  const regions = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    await c.exportFoundryScene({ path: 'crate.lcscene', pixelsPerGrid: 32 });
    const sink = c.exportSink as unknown as {
      packages: Map<string, { plan: { path: string; bytes?: Uint8Array }[] }>;
    };
    const first = sink.packages.get('crate.lcscene')?.plan[0];
    const file = JSON.parse(new TextDecoder().decode(first?.bytes)) as {
      scene: { regions: { name: string; shapes: { points: number[] }[] }[] };
    };
    return file.scene.regions.map((r) => [
      r.name,
      r.shapes.map((s) => [Math.min(...s.points), Math.max(...s.points)]),
    ]);
  });
  // One cell around 5, 3 at 32 px per cell.
  expect(regions).toEqual([['Ground floor ceiling', [[2.5 * 32, 5.5 * 32]]]]);
});

test('text over a roof is in the image of the roofs, what lies beside it only in that of the floor (Q-189)', async ({
  page,
}) => {
  await openEditor(page);
  const house = rect(2, 2, 8, 5);
  await dispatch(page, 'room.add', { shape: house });
  await dispatch(page, 'roof.add', { shape: house, overhang: 0 });
  // A box from 6 to 14: half on the roof, half beside it.
  await dispatch(page, 'text.add', {
    text: 'i',
    x: 10,
    y: 4.5,
    size: 0.2,
    box: { fill: '00ff00', opacity: 1, border: null, padding: 5 },
  });
  await dispatch(page, 'text.add', {
    text: 'i',
    x: 4,
    y: 4.5,
    size: 0.2,
    audience: 'gm',
    box: { fill: 'ff0000', opacity: 1, border: null, padding: 5 },
  });
  await settled(page);
  const images = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const run = async (gmTexts: boolean) => {
      await c.exportFoundryScene({ path: 'inn.lcscene', pixelsPerGrid: 32, gmTexts });
      const sink = c.exportSink as unknown as {
        packages: Map<string, { images: Map<string, { width: number; rgba: Uint8Array }> }>;
      };
      const images = sink.packages.get('inn.lcscene')?.images;
      return (path: string, x: number, y: number) => {
        const img = images?.get(path);
        if (!img) throw new Error(`no ${path}`);
        const i = (Math.round(y * 32) * img.width + Math.round(x * 32)) * 4;
        return Array.from(img.rgba.slice(i, i + 4)).join();
      };
    };
    const players = await run(false);
    const result = {
      onRoof: players('levels/0-roofs.webp', 9.5, 4.2),
      beside: players('levels/0-roofs.webp', 10.5, 4.2),
      floorUnderRoof: players('levels/0.webp', 9.5, 4.2),
      floorBeside: players('levels/0.webp', 10.5, 4.2),
      secret: players('levels/0-roofs.webp', 4, 4.2),
    };
    const master = await run(true);
    return { ...result, secretForMaster: master('levels/0-roofs.webp', 4, 4.2) };
  });
  const green = '0,255,0,255';
  expect(images).toMatchObject({
    onRoof: green,
    beside: '0,0,0,0',
    floorUnderRoof: green, // seen when the roof fades
    floorBeside: green,
    secretForMaster: '255,0,0,255',
  });
  expect(images.secret).not.toBe('255,0,0,255');
});
