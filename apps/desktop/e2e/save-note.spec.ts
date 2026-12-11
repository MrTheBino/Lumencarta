import { expect, test } from '@playwright/test';
import { dispatch, openEditor } from './scenes';

// UI-22: saving shows a short note at the bottom, which goes by itself.

test('Ctrl+S shows "Saved to …" at the bottom, which goes after a few seconds', async ({
  page,
}) => {
  await openEditor(page);
  // The browser build has no file dialog: give the map a path first.
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.save('/maps/forest.lumencarta'),
  );
  await expect(page.getByTestId('message')).toBeHidden();
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
  });
  await page.keyboard.press('Control+s');
  const note = page.getByTestId('message');
  await expect(note).toHaveText(/Saved to \/maps\/forest\.lumencarta\./);
  const box = await note.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box && box.y > height / 2).toBe(true); // at the bottom
  await expect(note).toBeHidden({ timeout: 6000 });
  expect(
    await page.evaluate(() => window.__lumencarta?.controller?.session.document.history.isDirty),
  ).toBe(false);
});
