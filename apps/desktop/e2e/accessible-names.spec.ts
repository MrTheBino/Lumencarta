import { expect, test, type Page } from '@playwright/test';
import { dispatch, mapPoint, menu, openEditor, settled } from './scenes';

// Phase 16 (P16-04): every control of the editor has an accessible name, so tests and assistive
// technology find it by name. The name is computed as browsers do, simplified: aria-label,
// aria-labelledby, a <label> around or for it, title, or its visible text.

/** Visible interactive elements without a name, described for the failure message. */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
      );
    };
    const nameOf = (el: Element): string => {
      const aria = el.getAttribute('aria-label');
      if (aria?.trim()) return aria;
      const by = el.getAttribute('aria-labelledby');
      if (by)
        return by
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ');
      const id = el.getAttribute('id');
      if (id) {
        const forLabel = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (forLabel?.textContent.trim()) return forLabel.textContent;
      }
      const wrapping = el.closest('label');
      if (wrapping) {
        // The label's own text, without the text of the control itself (e.g. a select's options).
        const clone = wrapping.cloneNode(true) as HTMLElement;
        for (const c of clone.querySelectorAll('select, option, textarea')) c.remove();
        if (clone.textContent.trim()) return clone.textContent;
      }
      const title = el.getAttribute('title');
      if (title?.trim()) return title;
      if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') return el.textContent;
      if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit'))
        return el.value;
      const placeholder = el.getAttribute('placeholder');
      return placeholder ?? '';
    };
    const out: string[] = [];
    for (const el of document.querySelectorAll(
      'button, input, select, textarea, [role="button"]',
    )) {
      if (!visible(el)) continue;
      if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
      if (nameOf(el).trim() === '')
        out.push(
          `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid') ?? ''}]` : ''} in ${el.closest('[data-testid]')?.getAttribute('data-testid') ?? '?'}`,
        );
    }
    return out;
  });
}

test('every visible control has an accessible name, in the main views and panels', async ({
  page,
}) => {
  test.setTimeout(120_000); // a walk through many views, not one action
  await openEditor(page);
  await dispatch(page, 'room.add', {
    id: 'hall',
    shape: { type: 'rectangle', x: 12, y: 7, width: 6, height: 4 },
  });
  await dispatch(page, 'door.place', { id: 'door', near: { x: 15, y: 7 } });
  await dispatch(page, 'wall.draw', {
    id: 'fence',
    points: [
      { x: 20, y: 7 },
      { x: 24, y: 7 },
    ],
  });
  await dispatch(page, 'asset.place', {
    id: 'crate',
    pack: 'mini0001',
    path: 'textures/objects/crate_1x1.png',
    x: 13 * 256,
    y: 8 * 256,
  });
  await dispatch(page, 'roof.add', {
    id: 'roof',
    shape: { type: 'rectangle', x: 2, y: 2, width: 4, height: 3 },
  });
  await dispatch(page, 'light.add', { id: 'lamp', x: 16 * 256, y: 9 * 256 });
  await dispatch(page, 'water.add', {
    id: 'pond',
    shape: { type: 'ellipse', cx: 24, cy: 15, rx: 2, ry: 1.5 },
  });
  await dispatch(page, 'text.add', {
    id: 'label',
    text: 'Crypt',
    x: 8,
    y: 14,
    box: {},
    audience: 'gm',
  });
  await settled(page);
  const found = new Set<string>();
  const check = async (where: string) => {
    for (const u of await unnamed(page)) found.add(`${where}: ${u}`);
  };
  await check('editor');
  // Every tool with its own options.
  for (const tool of [
    'room',
    'subtract',
    'wall',
    'door',
    'window',
    'move',
    'path',
    'floor',
    'water',
    'scatter',
    'light',
    'terrain',
    'opening',
    'connection',
    'mood',
    'roof',
    'text',
    'select',
  ]) {
    await page.evaluate((t) => {
      window.__lumencarta?.controller?.setTool(t as never);
    }, tool);
    await check(`tool ${tool}`);
  }
  for (const item of [
    'map.lighting',
    'map.look',
    'map.shadows',
    'file.export',
    'panel.settings',
    'panel.shortcuts',
    'panel.plugins',
    'panel.packs',
  ]) {
    await menu(page, item);
    await check(item);
    // Dialogs close with their own button; panels with Escape.
    const dialog = page.getByRole('dialog');
    if (await dialog.count()) await dialog.getByRole('button', { name: 'Close' }).first().click();
    else await page.keyboard.press('Escape');
  }
  // The selection panel of each kind of element.
  for (const id of ['hall', 'door', 'fence', 'crate', 'roof', 'lamp', 'pond', 'label']) {
    await page.evaluate((el) => {
      window.__lumencarta?.controller?.setTool('select');
      window.__lumencarta?.controller?.select([el]);
    }, id);
    await check(`panel of ${id}`);
  }
  // The pack editor.
  await page.getByTestId('area-packs').click();
  await check('pack editor');
  expect([...found]).toEqual([]);
});

test('mapPoint refuses a map point under a panel, with the panel named', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    window.__lumencarta?.controller?.fit();
  });
  // The map's top left corner lies under the tool bar after fitting.
  await expect(mapPoint(page, 0.5, 0.5)).rejects.toThrow(
    /mapPoint: the map point \(0\.5, 0\.5\) is covered by "toolbar"/,
  );
  await expect(mapPoint(page, 20, 12)).resolves.toMatchObject({ x: expect.any(Number) });
});
