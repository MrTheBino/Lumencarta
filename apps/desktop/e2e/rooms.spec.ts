import { expect, test, type Page } from '@playwright/test';

async function openEditor(page: Page): Promise<void> {
  await page.goto('/?fixture=editor');
  await page.waitForFunction(() => window.__lumencartaReady === true);
}

async function dispatch(page: Page, type: string, params: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ([t, p]) => {
      const c = window.__lumencarta?.controller;
      const layerId = c?.activeLayer()?.layerId;
      const result = c?.session.dispatch({ type: t, params: { layerId, ...p } });
      if (!result?.ok) throw new Error(result ? result.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await window.__lumencarta?.controller?.whenIdle();
  });
  await page.waitForTimeout(150);
}

const canvas = (page: Page) => page.locator('canvas');
const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

test.describe('rooms and walls', () => {
  test('round room, angled corridor and L-room merge into one room with one outer wall', async ({
    page,
  }) => {
    await openEditor(page);
    await dispatch(page, 'room.add', { shape: rect(2, 2, 6, 2) });
    await dispatch(page, 'room.add', { shape: rect(2, 2, 2, 6) });
    await dispatch(page, 'room.add', {
      shape: {
        type: 'polygon',
        points: [
          { x: 7, y: 3 },
          { x: 8, y: 2.5 },
          { x: 13, y: 8 },
          { x: 12, y: 8.5 },
        ],
      },
    });
    await dispatch(page, 'room.add', {
      shape: { type: 'ellipse', cx: 14, cy: 10, rx: 2.5, ry: 2.5 },
    });
    await settled(page);
    await expect(canvas(page)).toHaveScreenshot('rooms-merged.png');
  });

  test('acute angles, tight curves, corners, holes and free walls', async ({ page }) => {
    await openEditor(page);
    await dispatch(page, 'room.add', {
      shape: {
        type: 'polygon',
        points: [
          { x: 2, y: 2 },
          { x: 9, y: 4 },
          { x: 2, y: 5 },
        ],
      },
    }); // ~ 27° tip
    await dispatch(page, 'room.add', { shape: { type: 'ellipse', cx: 14, cy: 4, rx: 1, ry: 1 } }); // tight curve
    await dispatch(page, 'room.add', { shape: rect(19, 2, 6, 6) });
    await dispatch(page, 'room.subtract', { shape: rect(21, 4, 2, 2) }); // hole with its own wall
    await dispatch(page, 'room.add', {
      shape: rect(3, 10, 5, 4),
      wall: { builtin: 'wall-wood' },
      floor: { builtin: 'floor-wood' },
    });
    await dispatch(page, 'wall.draw', {
      points: [
        { x: 11, y: 10 },
        { x: 14, y: 12 },
        { x: 17, y: 10 },
        { x: 18, y: 14 },
      ],
    }); // open: square ends
    await dispatch(page, 'wall.draw', {
      points: [
        { x: 21, y: 11 },
        { x: 25, y: 11 },
        { x: 23, y: 15 },
      ],
      closed: true,
      join: 'mitre',
    });
    await settled(page);
    await expect(canvas(page)).toHaveScreenshot('walls-angles-curves-corners.png');
  });
});
