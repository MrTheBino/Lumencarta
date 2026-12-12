import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// Phase 19 (Q-171): without the editor, the hidden app draws the map only into the pictures asked
// for, and light maps share the shadows they computed. Nothing may look different for it.

const crate = 'textures/objects/crate_1x1.png';

/** Objects in sunlight, some in other colours, a room with a door and a lamp, an opening. */
async function scene(page: Page): Promise<void> {
  const run = (type: string, params: object) =>
    page.evaluate(
      ([t, p]) => {
        const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
        if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
      },
      [type, params] as const,
    );
  await run('map.setProperties', { widthCells: 16, heightCells: 10 });
  await run('map.setSun', { preset: 'moon', direction: 30, elevation: 40 });
  const rect = (x: number, y: number, width: number, height: number) => ({
    type: 'rectangle',
    x,
    y,
    width,
    height,
  });
  await dispatch(page, 'room.add', { shape: rect(8, 2, 6, 5) });
  await dispatch(page, 'door.place', { near: { x: 10, y: 7 } });
  await dispatch(page, 'light.add', { x: 11 * 256, y: 4 * 256, range: 3, color: 'ffb060' });
  for (let i = 0; i < 12; i++)
    await dispatch(page, 'asset.place', {
      pack: 'mini0001',
      path: i % 3 === 0 ? 'textures/objects/table_2x1.png' : crate,
      x: (1.5 + (i % 4) * 1.7) * 256,
      y: (1.5 + Math.floor(i / 4) * 3) * 256,
      rotation: i * 25,
      mirror: i % 2 === 1,
      height: 1 + (i % 3),
      ...(i % 2 === 0 && { adjust: { hue: i * 10, brightness: 0.1 } }),
    });
}

const preview = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const result = (await window.__lumencarta?.controller?.previewImage({
      floorId: null,
      maxSize: 800,
      light: true,
      ambient: null,
      region: null,
    })) as { ok: boolean; image: { data: string } };
    if (!result.ok) throw new Error(JSON.stringify(result));
    return result.image.data;
  });

test('the hidden app gives the editor’s picture without drawing the map for itself', async ({
  page,
}) => {
  await openEditor(page);
  await scene(page);
  await settled(page);
  const inEditor = await preview(page);
  await openEditor(page, '&hidden');
  await scene(page);
  const work = await page.evaluate(() => window.__lumencarta?.controller?.sunStats());
  expect(work).toEqual({ shadows: 0, masks: 0 });
  const first = await preview(page);
  const second = await preview(page); // from kept shadows and copies
  expect(first.length).toBeGreaterThan(10_000);
  expect(first === inEditor).toBe(true);
  expect(second === inEditor).toBe(true);
});

test('a kept shadow is not used for an object that changed', async ({ page }) => {
  const changed = async (): Promise<void> => {
    await page.evaluate(() => {
      const c = window.__lumencarta?.controller;
      const assets = (c?.session.document.state.floors[0]?.layers[0]?.elements ?? [])
        .filter((e) => e.kind === 'asset')
        .slice(0, 5)
        .map((e) => e.id);
      const [a, b, d, e, f] = assets;
      const r = c?.session.dispatch({
        type: 'asset.update',
        params: {
          assets: [
            { id: a, x: 700 },
            { id: b, rotation: 133 },
            { id: d, scale: 1.4 },
            { id: e, mirror: false },
            { id: f, height: 5 },
          ],
        },
      });
      if (!r?.ok) throw new Error('not changed');
    });
  };
  await openEditor(page, '&hidden');
  await scene(page);
  const before = await preview(page);
  await changed();
  const after = await preview(page);
  expect(after === before).toBe(false);
  // The same map with nothing kept.
  await openEditor(page, '&hidden');
  await scene(page);
  await changed();
  expect((await preview(page)) === after).toBe(true);
});

test('the same map sent again keeps its textures; another choice of packs loads them anew', async ({
  page,
}) => {
  await openEditor(page, '&hidden');
  await scene(page);
  // As the MCP server sends a map for every picture: the same content, nothing the same object.
  const sendAgain = (packs: string[]): Promise<number | undefined> =>
    page.evaluate(async (chosen) => {
      const c = window.__lumencarta?.controller;
      if (!c) throw new Error('editor not started');
      const map = structuredClone({ ...c.session.document.state, packs: chosen });
      const held = window as unknown as { textures?: unknown };
      const adopted = c.session.adoptMap(map, true);
      if (!adopted.ok) throw new Error(adopted.error.message);
      await c.packsFollowed();
      const kept = held.textures === c.textures;
      held.textures = c.textures;
      return kept ? c.textures?.coloredCopies : -1;
    }, packs);
  await sendAgain(['mini0001']);
  const first = await preview(page);
  expect(await sendAgain(['mini0001'])).toBe(6); // the six coloured objects
  expect((await preview(page)) === first).toBe(true);
  expect(await sendAgain(['mini0001', 'another'])).toBe(-1);
});
