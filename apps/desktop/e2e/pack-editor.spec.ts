import { miniLcpack, testImage } from '@lumencarta/ddpack/testing';
import { expect, test, type Page } from '@playwright/test';
import { openEditor } from './scenes';

// Phase 14 (P14-05): the pack editor area with files held in memory (the browser build).

/** Puts files into the memory host and queues the answers of the next dialogs. */
async function prepare(
  page: Page,
  files: Record<string, number[]>,
  answers: (string | string[] | null)[],
): Promise<void> {
  await page.evaluate(
    ([f, a]) => {
      const host = window.__lumencarta?.packHost;
      if (!host) throw new Error('no pack host');
      for (const [path, bytes] of Object.entries(f)) host.files.set(path, Uint8Array.from(bytes));
      host.answers.push(...a);
    },
    [files, answers] as const,
  );
}

const image = (r: number, g: number, b: number) => Array.from(testImage(64, 64, [r, g, b]));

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
  // Undo goes back step by step.
  await page.getByTestId('pack-undo').click();
  await expect(page.getByTestId('pack-problems')).toContainText('The pack has no cover image');
  await expect(editor).toHaveScreenshot('pack-editor.png', {
    stylePath: './e2e/panel-screenshot.css',
  });
  // Back to the map: the map editor is still there.
  await page.getByTestId('area-map').click();
  await expect(editor).toBeHidden();
});

test('open an existing pack: its files, tags and definitions; the ID stays fixed', async ({
  page,
}) => {
  await openEditor(page);
  await page.getByTestId('area-packs').click();
  await prepare(page, { '/packs/mini.lcpack': Array.from(miniLcpack()) }, ['/packs/mini.lcpack']);
  await page.getByTestId('pack-open').click();
  await expect(page.getByTestId('pack-item')).toHaveCount(4);
  await expect(page.getByTestId('pack-id')).toBeDisabled();
  await expect(page.getByTestId('pack-name')).toHaveValue('Mini Lumencarta Pack');
  await page.getByTestId('pack-search').fill('furniture');
  await expect(page.getByTestId('pack-item')).toHaveCount(2); // tagged Furniture
  // A DungeonDraft pack is refused with a clear message.
  await prepare(page, { '/packs/dd.dungeondraft_pack': [0x47, 0x44, 0x50, 0x43, 0, 0, 0, 0] }, [
    '/packs/dd.dungeondraft_pack',
  ]);
  await page.getByTestId('pack-open').click();
  await expect(page.getByTestId('pack-problems')).toContainText(
    'DungeonDraft packs are read-only in Lumencarta',
  );
});
