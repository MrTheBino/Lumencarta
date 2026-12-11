import { expect, test } from '@playwright/test';
import { dispatch, menu, menuItem, openEditor } from './scenes';

// Phase 16 (ADR-0025): recorded actions replay into exactly the same map.

test('record actions in the app, stop and save; the replay gives exactly the same map', async ({
  page,
}) => {
  await openEditor(page);
  await page.evaluate(() =>
    window.__lumencarta?.controller?.session.dispatch({
      type: 'map.setProperties',
      params: { name: 'Bug', widthCells: 30, heightCells: 20 },
    }),
  );
  await menu(page, 'file.record');
  await expect(page.getByTestId('recording-indicator')).toBeVisible();
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 4, y: 4, width: 6, height: 4 },
  });
  await dispatch(page, 'door.place', { near: { x: 7, y: 4 } });
  await dispatch(page, 'light.add', { x: 7 * 256, y: 6 * 256 });
  await menu(page, 'edit.undo'); // the light again
  // A brush stroke (a transaction of the editor).
  await page.evaluate(async () => {
    await window.__lumencarta?.controller?.scriptedStroke({
      tool: 'terrain',
      points: [
        { x: 12, y: 12 },
        { x: 18, y: 14 },
      ],
      size: 2,
      slot: 3,
    });
  });
  await expect(await menuItem(page, 'file.record')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('menu-item-file.record').click();
  await expect(page.getByTestId('recording-indicator')).toBeHidden();
  const result = await page.evaluate(async () => {
    const c = window.__lumencarta?.controller;
    if (!c) throw new Error('editor not started');
    const recorded = JSON.stringify(c.session.document.state);
    // Start somewhere else, then replay the saved file.
    c.session.createMap({ name: 'Other' }, true);
    const replay = await c.session.replay('Bug recording.lcrec', true);
    return { replay, same: JSON.stringify(c.session.document.state) === recorded };
  });
  expect(result.replay).toMatchObject({ ok: true, matches: true, steps: 5 });
  expect(result.same).toBe(true);
});
