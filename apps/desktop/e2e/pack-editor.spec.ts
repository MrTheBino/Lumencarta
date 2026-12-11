import { largeLcpack, miniLcpack, testImage } from '@lumencarta/ddpack/testing';
import { expect, test, type Page } from '@playwright/test';
import { expectPanelScreenshot, openEditor } from './scenes';

// Phase 14 (P14-05): the pack editor area with files held in memory (the browser build).

/**
 * Puts files into the memory host and queues the answers of the next dialogs. The bytes travel
 * as base64: Playwright serializes a number array element by element, which took 12 s for the
 * 0.8 MB mini pack (Q-108).
 */
async function prepare(
  page: Page,
  files: Record<string, Uint8Array>,
  answers: (string | string[] | null)[],
): Promise<void> {
  const encoded = Object.fromEntries(
    Object.entries(files).map(([path, bytes]) => [path, Buffer.from(bytes).toString('base64')]),
  );
  await page.evaluate(
    ([f, a]) => {
      const host = window.__lumencarta?.packHost;
      if (!host) throw new Error('no pack host');
      for (const [path, base64] of Object.entries(f)) {
        host.files.set(
          path,
          Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0)),
        );
      }
      host.answers.push(...a);
    },
    [encoded, answers] as const,
  );
}

const image = (r: number, g: number, b: number) => testImage(64, 64, [r, g, b]);

test('make a pack: add images and a folder, name, tag, move, fill in, save', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  const editor = page.getByTestId('pack-editor');
  await expect(editor).toBeVisible();
  await prepare(
    page,
    {
      '/art/crate_1x1.png': image(200, 140, 70),
      '/art/barrel_1x1.png': image(120, 80, 40),
      '/art/walls/granite.png': image(128, 128, 128),
      '/art/walls/granite_end.png': image(100, 100, 100),
      '/art/cover.png': image(30, 60, 90),
    },
    [
      ['/art/crate_1x1.png', '/art/barrel_1x1.png'],
      '/art/walls',
      ['/art/cover.png'],
      '/out/forest.lcpack',
    ],
  );
  await page.getByTestId('pack-add-images').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(2);
  await page.getByTestId('pack-kind-walls').click();
  await page.getByTestId('pack-add-folder').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(2);
  // The wall: use the granite image as a wall (its end cap is there).
  await page.getByTestId('pack-item').filter({ hasText: 'granite.png' }).click();
  await page.getByTestId('pack-define-wall').click();
  // Objects: rename the barrel, tag both.
  await page.getByTestId('pack-kind-objects').click();
  await page.getByTestId('pack-item').filter({ hasText: 'barrel' }).click();
  await page.getByTestId('pack-rename').fill('cask_1x1.png');
  await page.getByTestId('pack-rename').press('Enter');
  await page.getByTestId('pack-item').first().click();
  await page
    .getByTestId('pack-item')
    .last()
    .click({ modifiers: ['Shift'] });
  await page.getByTestId('pack-tag').fill('Containers');
  await page.getByTestId('pack-tag').press('Enter');
  // Saving is refused until the pack has name, author, ID and licence.
  await expect(page.getByTestId('pack-save')).toBeDisabled();
  await expect(page.getByTestId('pack-problems')).toContainText('The pack needs a name.');
  await page.getByTestId('pack-name').fill('Dark Forest');
  await page.getByTestId('pack-name').press('Tab');
  await page.getByTestId('pack-author').fill('Mira');
  await page.getByTestId('pack-author').press('Tab');
  await page.getByTestId('pack-suggest-id').click();
  await expect(page.getByTestId('pack-id')).toHaveValue('mira-dark-forest');
  await page.getByTestId('pack-license').fill('CC BY 4.0');
  await page.getByTestId('pack-license').press('Tab');
  await page.getByTestId('pack-cover').click();
  await expect(page.getByTestId('pack-problems')).toContainText('Ready to save.');
  // Undo and redo go step by step.
  await page.getByTestId('pack-undo').click();
  await expect(page.getByTestId('pack-problems')).toContainText('The pack has no cover image');
  await expectPanelScreenshot(editor, 'pack-editor.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
  await page.getByTestId('pack-redo').click();
  await expect(page.getByTestId('pack-problems')).toContainText('Ready to save.');
  await page.getByTestId('pack-save').click();
  await expect(page.getByTestId('pack-problems')).toContainText('Saved forest.lcpack');
  const plan = await page.evaluate(() =>
    window.__lumencarta?.packHost?.written.get('/out/forest.lcpack')?.map((f) => f.path),
  );
  expect(plan).toEqual([
    'pack.json',
    'tags.json',
    'data/walls/granite.json',
    'cover.png',
    'textures/objects/cask_1x1.png',
    'textures/objects/crate_1x1.png',
    'textures/walls/granite.png',
    'textures/walls/granite_end.png',
  ]);
  // Back to the map: the map editor is still there.
  await page.getByTestId('area-map').click();
  await expect(editor).toBeHidden();
});

test('open an existing pack: its files, tags and definitions; the ID stays fixed', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(page, { '/packs/mini.lcpack': miniLcpack() }, ['/packs/mini.lcpack']);
  await page.getByTestId('pack-open').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(4);
  await expect(page.getByTestId('pack-id')).toBeDisabled();
  await expect(page.getByTestId('pack-name')).toHaveValue('Mini Lumencarta Pack');
  await page.getByTestId('pack-search').fill('furniture');
  await expect(page.getByTestId('pack-item')).toHaveCount(2); // tagged Furniture
  // A DungeonDraft pack is refused with a clear message.
  await prepare(
    page,
    { '/packs/dd.dungeondraft_pack': Uint8Array.of(0x47, 0x44, 0x50, 0x43, 0, 0, 0, 0) },
    ['/packs/dd.dungeondraft_pack'],
  );
  await page.getByTestId('pack-open').click();
  await expect(page.getByTestId('pack-problems')).toContainText(
    'DungeonDraft packs are read-only in Lumencarta',
  );
});

test('a new version: the editor names removed and renamed assets and asks for a new version number', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(page, { '/packs/mini.lcpack': miniLcpack() }, ['/packs/mini.lcpack']);
  await page.getByTestId('pack-open').click();
  await page.getByTestId('pack-kind-objects').click();
  await page.getByTestId('pack-item').filter({ hasText: 'table' }).click();
  await page.getByTestId('pack-remove').click();
  await page.getByTestId('pack-item').filter({ hasText: 'crate' }).click();
  await page.getByTestId('pack-rename').fill('box_1x1.png');
  await page.getByTestId('pack-rename').press('Enter');
  await page.getByTestId('pack-save').click();
  const confirm = page.getByTestId('pack-confirm');
  await expect(confirm).toContainText('The version is still 1.0');
  await expect(confirm).toContainText('removed: textures/objects/table_2x1.png');
  await expect(confirm).toContainText(
    'renamed: textures/objects/crate_1x1.png → textures/objects/box_1x1.png',
  );
  await expectPanelScreenshot(confirm, 'pack-confirm.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
  await page.getByTestId('pack-confirm-bump').click();
  await expect(page.getByTestId('pack-problems')).toContainText('Saved mini.lcpack');
  await expect(page.getByTestId('pack-version')).toHaveValue('1.1.0');
  // The saved pack is the new base: saving again without changes asks only about the version.
  const saved = await page.evaluate(() =>
    window.__lumencarta?.packHost?.written.get('/packs/mini.lcpack')?.map((f) => f.path),
  );
  expect(saved).toContain('textures/objects/box_1x1.png');
  expect(saved).not.toContain('textures/objects/table_2x1.png');
});

test('try on the map: the draft is loaded as a pack of the map editor without saving', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(page, { '/art/rock_1x1.png': image(90, 90, 90) }, [['/art/rock_1x1.png']]);
  await page.getByTestId('pack-add-images').click();
  await page.getByTestId('pack-name').fill('Rocks');
  await page.getByTestId('pack-name').press('Tab');
  await page.getByTestId('pack-author').fill('Ann');
  await page.getByTestId('pack-author').press('Tab');
  await page.getByTestId('pack-suggest-id').click();
  await page.getByTestId('pack-try').click();
  await expect(page.getByTestId('pack-editor')).toBeHidden(); // back on the map
  const entries = await page.evaluate(() => {
    const c = window.__lumencarta?.controller as unknown as {
      ui: { catalog: { searchAll(q: object): { packId: string; path: string }[] } };
    };
    return c.ui.catalog
      .searchAll({})
      .filter((e) => e.packId === 'ann-rocks')
      .map((e) => e.path);
  });
  expect(entries).toEqual(['textures/objects/rock_1x1.png']);
  // Nothing was saved.
  const saved = await page.evaluate(() =>
    [...(window.__lumencarta?.packHost?.written.keys() ?? [])].filter(
      (k) => !k.startsWith('/tmp/'),
    ),
  );
  expect(saved).toEqual([]);
});

test('roof styles: a folder with tiles, edge, ridge and hip becomes one style; a missing part is named', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(
    page,
    {
      '/art/roofs/red/tiles.png': image(150, 60, 40),
      '/art/roofs/red/edge.png': image(120, 50, 30),
      '/art/roofs/red/ridge.png': image(90, 40, 30),
      '/art/roofs/red/hip.png': image(100, 45, 35),
      '/art/roofs/red/old/tiles.png': image(10, 10, 10), // below the folder: not part of it
      '/art/roofs/slate/tiles.png': image(80, 80, 90),
    },
    ['/art/roofs/red', '/art/roofs/slate'],
  );
  await page.getByTestId('pack-kind-roofs').click();
  await page.getByTestId('pack-add-roof').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(4);
  await expect(page.getByTestId('pack-item').first()).toContainText('red / edge.png');
  await page.getByTestId('pack-add-roof').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(5);
  await page.getByTestId('pack-item').filter({ hasText: 'slate / tiles.png' }).click();
  await expect(page.getByTestId('pack-roof-style')).toHaveText(
    'Roof style “slate” – lacks edge, ridge, hip',
  );
  await expect(page.getByTestId('pack-problems')).toContainText(
    'The roof style "slate" lacks edge, ridge, hip',
  );
  await page.getByTestId('pack-item').filter({ hasText: 'red / hip.png' }).click();
  await expect(page.getByTestId('pack-roof-style')).toHaveText('Roof style “red”: complete');
  await expect(page.getByTestId('pack-move')).toBeHidden(); // roof parts stay in their style
  const paths = await page.evaluate(() =>
    window.__lumencarta?.packEditor?.draft.assets.map((a) => a.path),
  );
  expect(paths).toEqual([
    'textures/roofs/red/tiles.png',
    'textures/roofs/red/edge.png',
    'textures/roofs/red/ridge.png',
    'textures/roofs/red/hip.png',
    'textures/roofs/slate/tiles.png',
  ]);
});

test('a pack of 10,000 images opens in the editor in a few seconds; the grid shows a page', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(page, { '/packs/large.lcpack': largeLcpack(10_000) }, ['/packs/large.lcpack']);
  const started = Date.now();
  await page.getByTestId('pack-open').click();
  await expect(page.getByTestId('pack-kind-all')).toContainText('10000');
  await expect(page.getByTestId('pack-item')).toHaveCount(200); // one page of the grid
  const ms = Date.now() - started;
  console.log(`pack editor: 10,000 images open and shown in ${String(ms)} ms`);
  expect(ms).toBeLessThan(5000); // "a few seconds" (phase 14, Done when)
});
