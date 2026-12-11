import { expect, test, type Page } from '@playwright/test';
import { dispatch, openEditor, settled } from './scenes';

// UI-12: posts at wall corners.

/** A command without a layer (styles). */
async function command(page: Page, type: string, params: Record<string, unknown>) {
  await page.evaluate(
    ([t, p]) => {
      const r = window.__lumencarta?.controller?.session.dispatch({ type: t, params: p });
      if (!r?.ok) throw new Error(r ? r.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

const at = async (page: Page, cx: number, cy: number) => {
  const box = await page.locator('canvas').boundingBox();
  const p = await page.evaluate(
    ([x, y]) =>
      window.__lumencarta?.controller?.toScreen({ x: x * 256, y: y * 256 }) ?? { x: 0, y: 0 },
    [cx, cy] as const,
  );
  return { x: (box?.x ?? 0) + p.x, y: (box?.y ?? 0) + p.y };
};

/** A room with wooden posts and a free wall with stone posts that turns twice. */
async function scene(page: Page): Promise<void> {
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 12, y: 6, width: 6, height: 4 },
  });
  await command(page, 'room.setStyle', {
    id: 'hall',
    posts: { texture: { builtin: 'post-wood' }, size: 0.4 },
  });
  await dispatch(page, 'wall.draw', {
    id: 'fence',
    points: [
      { x: 19, y: 6 },
      { x: 22, y: 6 },
      { x: 22, y: 9 },
      { x: 24, y: 10 },
    ],
  });
  await command(page, 'wall.setStyle', {
    id: 'fence',
    posts: { texture: { builtin: 'post-stone' }, size: 0.5 },
  });
}

test('zoomed: wooden posts on a room, stone posts on a free wall (corners and ends)', async ({
  page,
}) => {
  await openEditor(page);
  await scene(page);
  await page.evaluate(() => {
    const c = window.__lumencarta?.controller;
    const box = document.querySelector('canvas')?.getBoundingClientRect();
    if (!c || !box) return;
    c.fit();
    const p = c.toScreen({ x: 19.8 * 256, y: 7.8 * 256 });
    c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 2.5);
  });
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await expect(page).toHaveScreenshot('posts-zoom.png', {
    clip: {
      x: box.x + box.width / 2 - 200,
      y: box.y + box.height / 2 - 200,
      width: 400,
      height: 400,
    },
  });
});

test('the room panel switches posts to stone, resizes and removes them, one undo step each', async ({
  page,
}) => {
  await openEditor(page);
  await scene(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
    window.__lumencarta?.controller?.setTool('select');
  });
  const inside = await at(page, 15, 8);
  await page.mouse.click(inside.x, inside.y);
  await expect(page.getByTestId('selection-panel')).toContainText('Room');
  await expect(page.getByTestId('posts-choice')).toHaveValue('post-wood');
  await page.getByTestId('posts-choice').selectOption('post-stone');
  await page.getByTestId('posts-size').fill('0.6');
  await page.getByTestId('posts-size').press('Enter');
  const hall = () =>
    page.evaluate(() =>
      window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.find(
        (e) => e.id === 'hall',
      ),
    );
  expect(await hall()).toMatchObject({ posts: { texture: { builtin: 'post-stone' }, size: 0.6 } });
  await page.getByTestId('posts-choice').selectOption('none');
  expect(await hall()).not.toHaveProperty('posts');
  const steps = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoSteps,
  );
  expect(steps?.slice(-3)).toEqual(['Change room', 'Change room', 'Change room']);
});
