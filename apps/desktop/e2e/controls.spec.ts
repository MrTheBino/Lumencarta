import { expect, test } from '@playwright/test';
import { openEditor } from './scenes';

test('dropdown lists are readable: light text on a dark background (maintainer feedback)', async ({
  page,
}) => {
  await openEditor(page);
  const colors = await page.evaluate(() => {
    const select = document.querySelector('[data-testid="layer-select"]');
    const option = select?.querySelector('option');
    if (!select || !option) throw new Error('no select');
    const s = getComputedStyle(select);
    const o = getComputedStyle(option);
    return {
      scheme: getComputedStyle(document.documentElement).colorScheme,
      select: [s.color, s.backgroundColor],
      option: [o.color, o.backgroundColor],
    };
  });
  const luminance = (rgb: string) => {
    const [r, g, b] = (rgb.match(/\d+/g) ?? ['0', '0', '0']).map(Number);
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  };
  expect(colors.scheme).toBe('dark');
  for (const [text, background] of [colors.select, colors.option]) {
    expect(luminance(text ?? '') - luminance(background ?? '')).toBeGreaterThan(120); // clearly lighter text
  }
});
