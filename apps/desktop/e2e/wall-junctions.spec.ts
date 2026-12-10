import { expect, test, type Page } from '@playwright/test';
import { junctionScene } from './junction-scene';
import { dispatch, openEditor, settled } from './scenes';

// Phase 10, UI-7: free walls join other walls cleanly (Lumencarta's own look).

test('free walls join room walls and each other without end caps or edges', async ({ page }) => {
  await openEditor(page);
  await junctionScene(page);
  await expect(page.locator('canvas')).toHaveScreenshot('wall-junctions.png');
});

/** Zooms the editor onto a map point (cells) and returns the clip of the centre for a screenshot. */
async function zoomOn(page: Page, cx: number, cy: number) {
  await page.evaluate(
    ([x, y]) => {
      const c = window.__lumencarta?.controller;
      const box = document.querySelector('canvas')?.getBoundingClientRect();
      if (!c || !box) return;
      c.fit();
      const p = c.toScreen({ x: x * 256, y: y * 256 });
      c.moveCamera(box.width / 2 - p.x, box.height / 2 - p.y, 5);
    },
    [cx, cy] as const,
  );
  await settled(page);
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return {
    x: box.x + box.width / 2 - 120,
    y: box.y + box.height / 2 - 120,
    width: 240,
    height: 240,
  };
}

test('zoomed: a tee on a free wall and on the room wall, and a corner', async ({ page }) => {
  await openEditor(page);
  await junctionScene(page);
  await expect(page).toHaveScreenshot('wall-junction-tee.png', { clip: await zoomOn(page, 4, 5) });
  await expect(page).toHaveScreenshot('wall-junction-room.png', { clip: await zoomOn(page, 1, 5) });
  await expect(page).toHaveScreenshot('wall-junction-corner.png', {
    clip: await zoomOn(page, 13, 3),
  });
});

test('drawing a wall snaps onto walls and continues a free wall from its end', async ({ page }) => {
  await openEditor(page);
  await dispatch(page, 'wall.draw', {
    id: 'w',
    points: [
      { x: 2, y: 2 },
      { x: 6, y: 2 },
    ],
  });
  await page.getByTestId('tool-wall').click();
  const at = async (x: number, y: number) => {
    const p = await page.evaluate(
      ([wx, wy]) => window.__lumencarta?.controller?.toScreen({ x: wx, y: wy }),
      [x, y] as const,
    );
    const box = await page.locator('canvas').boundingBox();
    if (!p || !box) throw new Error('no canvas');
    return { x: box.x + p.x, y: box.y + p.y };
  };
  // Start a little off the wall's end: it snaps onto the end and continues the wall.
  const start = await at(6 * 256 + 6, 2 * 256 - 5);
  const end = await at(6 * 256, 5 * 256);
  await page.mouse.click(start.x, start.y);
  await page.mouse.click(end.x, end.y);
  await page.keyboard.press('Enter');
  await settled(page);
  const walls = await page.evaluate(() =>
    window.__lumencarta?.controller?.session.document.state.floors[0]?.layers[0]?.elements.filter(
      (e) => e.kind === 'wall',
    ),
  );
  // One wall: its old points exactly (the click snapped onto its end), then the new point.
  expect(walls?.map((w) => w.id)).toEqual(['w']);
  const points = (walls?.[0]?.['points'] ?? []) as { x: number; y: number }[];
  expect(points.slice(0, 2)).toEqual([
    { x: 512, y: 512 },
    { x: 1536, y: 512 },
  ]);
  expect(points).toHaveLength(3);
  expect(points[2]?.x).toBeCloseTo(1536, 1);
  expect(points[2]?.y).toBeCloseTo(1280, 1);
  const label = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history.undoLabel,
  );
  expect(label).toBe('Extend wall');
});
