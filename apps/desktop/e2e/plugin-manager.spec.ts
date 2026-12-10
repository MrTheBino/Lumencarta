import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { openEditor } from './scenes';

// Phase 11, P11-05: install (permissions confirmed on install), switch off and on, update, remove.

async function lanternFiles(version: string, permissions: string[]) {
  const bundled = await build({
    entryPoints: [
      join(import.meta.dirname, '../../../packages/mcp/test/fixtures/plugin-src/index.ts'),
    ],
    bundle: true,
    format: 'iife',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    write: false,
    logLevel: 'silent',
  });
  return [
    {
      name: 'plugin.json',
      text: JSON.stringify({
        id: 'lanterns',
        name: 'Lanterns',
        version,
        apiVersion: 1,
        main: 'plugin.js',
        permissions,
      }),
    },
    { name: 'plugin.js', text: bundled.outputFiles[0]?.text ?? '' },
  ];
}

const install = (page: Page, files: { name: string; text: string }[]) =>
  page.evaluate((f) => window.__lumencarta?.controller?.installPluginFiles(f), files);

const commands = (page: Page) =>
  page.evaluate(() =>
    window.__lumencarta?.controller?.session.document.registry.pluginCommands
      .list()
      .map((c) => c.type),
  );

test('install with confirmed permissions, switch off and on, update and remove', async ({
  page,
}) => {
  await openEditor(page);
  const questions: string[] = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    void dialog.accept();
  });

  expect(await install(page, await lanternFiles('1.0.0', []))).toBe(true);
  expect(questions.at(-1)).toContain('Install the plugin "Lanterns" 1.0.0?');
  expect(questions.at(-1)).toContain('It asks for no permissions');
  expect(await commands(page)).toEqual(['lanterns.add-lantern', 'lanterns.lantern-from-file']);

  await page.getByTestId('plugins-button').click();
  const row = page.getByTestId('plugin-lanterns');
  await row.getByTestId('plugin-enabled').uncheck();
  await expect(row).toContainText('Switched off');
  expect(await commands(page)).toEqual([]);
  await row.getByTestId('plugin-enabled').check();
  await expect(row).not.toContainText('Switched off');
  expect(await commands(page)).toHaveLength(2);

  // An update that asks for a new permission: confirmed and granted with the install.
  expect(await install(page, await lanternFiles('1.1.0', ['files.read']))).toBe(true);
  expect(questions.at(-1)).toContain('Update the plugin "Lanterns" from 1.0.0 to 1.1.0?');
  expect(questions.at(-1)).toContain('It asks to read files.');
  await expect(row).toContainText('1.1.0');
  await expect(row.getByTestId('permission-files.read')).toContainText('granted');

  await row.getByTestId('plugin-remove').click();
  expect(questions.at(-1)).toBe('Remove the plugin "Lanterns"? Its commands are gone after that.');
  await expect(row).toBeHidden();
  expect(await commands(page)).toEqual([]);
});

test('declining the question installs nothing; a broken plugin says why', async ({ page }) => {
  await openEditor(page);
  page.on('dialog', (dialog) => void dialog.dismiss());
  expect(await install(page, await lanternFiles('1.0.0', []))).toBe(false);
  expect(await commands(page)).toEqual([]);
  expect(await install(page, [{ name: 'plugin.js', text: 'x' }])).toBe(false);
  await expect(page.getByTestId('message')).toContainText(
    'Cannot install the plugin: This is not a plugin: it has no plugin.json.',
  );
});
