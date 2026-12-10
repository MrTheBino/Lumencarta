import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/** Runs a command like MCP would; `layerId` defaults to the active layer for commands that take one. */
export async function dispatch(
  page: Page,
  type: string,
  params: Record<string, unknown>,
): Promise<void> {
  await page.evaluate(
    ([t, p]) => {
      const c = window.__lumencarta?.controller;
      const needsLayer = !['room.move', 'wall.move', 'portal.setState', 'element.remove'].includes(
        t,
      );
      const layerId = needsLayer ? { layerId: c?.activeLayer()?.layerId } : {};
      const result = c?.session.dispatch({ type: t, params: { ...layerId, ...p } });
      if (!result?.ok) throw new Error(result ? result.error.message : 'editor not started');
    },
    [type, params] as const,
  );
}

export async function openEditor(page: Page, query = ''): Promise<void> {
  await page.goto(`/?fixture=editor${query}`);
  await page.waitForFunction(() => window.__lumencartaReady === true);
}

export async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await window.__lumencarta?.controller?.whenIdle();
  });
  await page.waitForTimeout(150);
}

const rect = (x: number, y: number, width: number, height: number) => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
});

/** Doors and windows on straight, angled and curved walls; a secret door; a moved room. */
export async function buildPortalScene(page: Page): Promise<void> {
  await dispatch(page, 'room.add', { id: 'hall', shape: rect(2, 2, 8, 5) });
  await dispatch(page, 'door.place', { near: { x: 5, y: 2 } });
  await dispatch(page, 'door.place', {
    near: { x: 10, y: 4.5 },
    texture: { builtin: 'door-double' },
  });
  await dispatch(page, 'window.place', { near: { x: 6, y: 7 } });
  await dispatch(page, 'door.place', { near: { x: 2, y: 4 }, portal: 'secret-door' });
  await dispatch(page, 'room.add', {
    id: 'tower',
    shape: { type: 'ellipse', cx: 16, cy: 5, rx: 2.5, ry: 2.5 },
  });
  await dispatch(page, 'door.place', { near: { x: 13.6, y: 6 } }); // on the curved wall
  await dispatch(page, 'room.add', {
    shape: {
      type: 'polygon',
      points: [
        { x: 3, y: 10 },
        { x: 9, y: 11 },
        { x: 8, y: 15 },
        { x: 2, y: 14 },
      ],
    },
  });
  await dispatch(page, 'door.place', { near: { x: 6, y: 10.5 }, flip: true }); // angled wall, mirrored
  await dispatch(page, 'room.add', { id: 'shed', shape: rect(19, 11, 4, 3) });
  await dispatch(page, 'door.place', { near: { x: 21, y: 11 } });
  await dispatch(page, 'room.move', { id: 'shed', dx: 3, dy: 2 }); // its door moves with it
}

/** Chooses a texture in a texture picker (UI-1): `key` like "b:floor-wood", or "none". */
export async function chooseTexture(page: Page, testid: string, key: string): Promise<void> {
  await page.getByTestId(testid).click();
  const picker = page.getByTestId('texture-picker');
  if (key === 'none') await picker.getByTestId('texture-none').click();
  else await picker.locator(`[data-testid="texture-option"][data-key="${key}"]`).click();
  await picker.waitFor({ state: 'detached' });
}

/**
 * The map canvas as an image without the DOM controls on top (tool bar, layer bar, …), like the
 * reference screenshots (`screenshot.css`): for comparing two states of the map itself.
 */
export async function canvasImage(page: Page): Promise<Buffer> {
  return page.locator('canvas').screenshot({ style: SCREENSHOT_CSS });
}

const SCREENSHOT_CSS = readFileSync(join(import.meta.dirname, 'screenshot.css'), 'utf8');
