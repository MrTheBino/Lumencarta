import { expect, test } from '@playwright/test';
import { buildPortalScene, openEditor, settled } from './scenes';

test('doors and windows on straight, angled and curved walls; secret door; moved room', async ({
  page,
}) => {
  await openEditor(page);
  await buildPortalScene(page);
  await settled(page);
  await expect(page.locator('canvas')).toHaveScreenshot('portals.png');
});
