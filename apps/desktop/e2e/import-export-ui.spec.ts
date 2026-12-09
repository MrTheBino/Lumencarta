import { expect, test } from '@playwright/test';
import { openEditor, settled } from './scenes';

/** A hand-written DungeonDraft map (structure as measured in docs/behavior; no pack content). */
const DD_MAP = JSON.stringify({
  world: {
    format: 3,
    width: 16,
    height: 10,
    levels: {
      '0': {
        label: 'Ground',
        walls: [
          {
            points: 'PoolVector2Array( 256, 256, 1792, 256, 1792, 1280, 256, 1280 )',
            texture: 'res://textures/walls/battlements.png',
            loop: true,
            portals: [
              {
                position: 'Vector2( 1152, 256 )',
                texture: 'res://textures/portals/door_06.png',
                radius: 128,
                point_index: 0,
                wall_distance: 0.583333,
                closed: true,
              },
              {
                position: 'Vector2( 896, 1280 )',
                texture: 'res://textures/portals/window_01.png',
                radius: 128,
                point_index: 2,
                wall_distance: 2.583333,
                closed: true,
              },
            ],
          },
          {
            points: 'PoolVector2Array( 2560, 512, 3328, 1536, 3840, 768 )',
            texture: 'res://textures/walls/battlements.png',
            loop: false,
            portals: [],
          },
        ],
        portals: [],
        objects: [{}],
      },
    },
  },
});

test('import walls and doors of a DungeonDraft map', async ({ page }) => {
  await openEditor(page);
  const ok = await page.evaluate(
    (text) => window.__lumencarta?.controller?.importDungeondraftText(text, 'dd-test') ?? false,
    DD_MAP,
  );
  expect(ok).toBe(true);
  await expect(page.getByTestId('message')).toContainText('Imported "dd-test".');
  await expect(page.getByTestId('message')).toContainText('object(s) not readable; skipped');
  await expect(page.getByTestId('status')).toContainText('dd-test');
  await page.getByTestId('message').getByRole('button', { name: 'Dismiss' }).click();
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('import.png');
});

test('a broken DungeonDraft map gives a clear error and keeps the open map', async ({ page }) => {
  await openEditor(page);
  const ok = await page.evaluate(
    () => window.__lumencarta?.controller?.importDungeondraftText('{"world":{}}', 'broken') ?? true,
  );
  expect(ok).toBe(false);
  await expect(page.getByTestId('message')).toContainText('Import failed:');
  await expect(page.getByTestId('message')).toContainText('not a DungeonDraft map');
});

test('export panel shows the image size and refuses WebP beyond its limit', async ({ page }) => {
  await openEditor(page);
  await page.getByTestId('export-button').click();
  const panel = page.getByTestId('export-panel');
  await expect(panel).toBeVisible();
  // The fixture map is 30 × 20 cells at 256 px per cell.
  await expect(page.getByTestId('export-size')).toContainText('7680 × 5120 px');
  await expect(page.getByTestId('export-size')).toContainText('Foundry draws its own grid');
  await panel.getByLabel('Pixels per grid cell').fill('100');
  await expect(page.getByTestId('export-size')).toContainText('3000 × 2000 px');
  await page.getByTestId('export-format').selectOption('webp');
  await panel.getByLabel('Pixels per grid cell').fill('1024');
  await expect(page.getByTestId('export-size')).toContainText('WebP allows at most 16383 px');
  await expect(panel.getByRole('button', { name: 'Export…' })).toBeDisabled();
  await expect(panel).toHaveScreenshot('export-panel.png');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toBeHidden();
});
