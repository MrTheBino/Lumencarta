import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor } from './scenes';

// Phase 11, P11-03: unsaved work survives a crash (here: a reload) as a recovery copy.

const rooms = (page: Page) =>
  page.evaluate(
    () =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
        (e) => e.kind === 'room',
      ).length,
  );

async function changeAndWaitForAutosave(page: Page): Promise<void> {
  await dispatch(page, 'room.add', {
    shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some((k) => k.startsWith('lumencarta.recovery.')),
      ),
    )
    .toBe(true);
}

test('after a crash, the next start offers the unsaved work back', async ({ page }) => {
  await openEditor(page, '&autosave=1');
  await changeAndWaitForAutosave(page);
  const messages: string[] = [];
  page.once('dialog', (dialog) => {
    messages.push(dialog.message());
    void dialog.accept();
  });
  await page.reload();
  await page.waitForFunction(() => window.__lumencartaReady === true);
  expect(messages[0]).toMatch(/found unsaved work on "Untitled map" from .*\. Restore it\?/);
  expect(await rooms(page)).toBe(1);
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history,
  );
  expect(history?.isDirty).toBe(true);
  await expect(page.getByTestId('message')).toContainText('Restored the unsaved work');
});

test('discarded work is gone; saved work leaves no recovery copy', async ({ page }) => {
  await openEditor(page, '&autosave=1');
  await changeAndWaitForAutosave(page);
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.reload();
  await page.waitForFunction(() => window.__lumencartaReady === true);
  expect(await rooms(page)).toBe(0);
  const left = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith('lumencarta.recovery.')),
  );
  expect(left).toEqual([]);

  await changeAndWaitForAutosave(page);
  await page.evaluate(() => window.__lumencarta?.controller?.session.save('/maps/x.lumencarta'));
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith('lumencarta.recovery.')),
      ),
    )
    .toEqual([]);
});
