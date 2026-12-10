import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { openEditor, settled } from './scenes';

// Phase 9 (ADR-0019): plugins run in a Web Worker in the app; their commands are run from the
// Plugins panel as one undo step; file access needs the user's permission.

interface Source {
  folder: string;
  manifest: string;
  code: string;
  error: null;
}

async function sources(): Promise<Source[]> {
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
  const manifest = (id: string, permissions: string[]) =>
    JSON.stringify({
      id,
      name: id,
      version: '1.0.0',
      apiVersion: 1,
      main: 'plugin.js',
      permissions,
    });
  return [
    {
      folder: 'lanterns',
      manifest: manifest('lanterns', ['files.read']),
      code: bundled.outputFiles[0]?.text ?? '',
      error: null,
    },
    {
      folder: 'escape',
      manifest: manifest('escape', []),
      code: await readFile(join(import.meta.dirname, 'fixtures/web-escape-plugin.js'), 'utf8'),
      error: null,
    },
  ];
}

async function openWithPlugins(page: Page): Promise<void> {
  const plugins = await sources();
  await page.addInitScript((list) => {
    window.__lumencartaTestPlugins = list;
  }, plugins);
  await openEditor(page);
  await page.getByTestId('plugins-button').click();
}

const elements = (page: Page) =>
  page.evaluate(() =>
    (window.__lumencarta?.controller?.session.document.state.floors ?? []).flatMap((f) =>
      f.layers.flatMap((l) => l.elements),
    ),
  );

test('a plugin command runs from the Plugins panel as one undo step', async ({ page }) => {
  await openWithPlugins(page);
  const panel = page.getByTestId('plugins-panel');
  await expect(panel.getByTestId('plugin-lanterns')).toContainText('lanterns');
  const entry = panel.getByTestId('plugin-entry-lanterns.add-lantern');
  await entry.locator('summary').click();
  const inputs = entry.locator('input[type="text"]');
  await inputs.nth(0).fill('384');
  await inputs.nth(1).fill('640');
  await entry.getByTestId('plugin-run').click();
  await expect
    .poll(() => elements(page))
    .toEqual([expect.objectContaining({ kind: 'light', x: 384, y: 640 })]);
  await settled(page);
  const history = await page.evaluate(
    () => window.__lumencarta?.controller?.session.document.history,
  );
  expect(history?.undoLabel).toBe('Add lantern');
  await page.evaluate(() => window.__lumencarta?.controller?.undo());
  expect(await elements(page)).toEqual([]);
});

test('file access needs the permission; the decision is asked once and kept', async ({ page }) => {
  await openWithPlugins(page);
  await page.evaluate(() => {
    const host = window.__lumencarta?.controller?.plugins?.host as unknown as {
      files: Map<string, string>;
    };
    host.files.set('lantern.txt', '512,256');
  });
  const lanterns = page.getByTestId('plugin-lanterns');
  const permission = lanterns.getByTestId('permission-files.read');
  await expect(permission).toContainText('Read files: asks for permission');
  const entry = lanterns.getByTestId('plugin-entry-lanterns.lantern-from-file');
  await entry.locator('summary').click();
  await entry.locator('input[type="text"]').fill('lantern.txt');
  await entry.getByTestId('plugin-run').click();
  await expect(
    page.getByText('may not read files: the permission "files.read" was not granted'),
  ).toBeVisible();
  expect(await elements(page)).toEqual([]);

  await permission.getByRole('button', { name: 'Allow' }).click();
  await expect(permission).toContainText('Read files: granted');
  await entry.getByTestId('plugin-run').click();
  await expect
    .poll(() => elements(page))
    .toEqual([expect.objectContaining({ kind: 'light', x: 512, y: 256 })]);

  await permission.getByRole('button', { name: 'Deny' }).click();
  await expect(permission).toContainText('Read files: denied');
  await entry.getByTestId('plugin-run').click();
  await expect(page.getByText('may not read files')).toBeVisible();
  expect(await elements(page)).toHaveLength(1);
});

test('plugin code cannot reach the network, the page or the app shell', async ({ page }) => {
  await openWithPlugins(page);
  const entry = page.getByTestId('plugin-entry-escape.probe');
  await entry.locator('summary').click();
  const message = page.waitForFunction(() => window.__lumencarta?.controller?.lastError());
  await entry.getByTestId('plugin-run').click();
  const text = String(await (await message).jsonValue());
  expect(JSON.parse(text)).toEqual({
    fetch: 'undefined',
    XMLHttpRequest: 'undefined',
    WebSocket: 'undefined',
    EventSource: 'undefined',
    importScripts: 'undefined',
    indexedDB: 'undefined',
    caches: 'undefined',
    Worker: 'undefined',
    document: 'undefined',
    window: 'undefined',
    __TAURI_INTERNALS__: 'undefined',
  });
});

test('broken plugins are listed with the reason', async ({ page }) => {
  await page.addInitScript(() => {
    window.__lumencartaTestPlugins = [
      {
        folder: 'no-manifest',
        manifest: null,
        code: null,
        error: 'No plugin.json in this folder.',
      },
      {
        folder: 'future',
        manifest: JSON.stringify({
          id: 'future',
          name: 'Future',
          version: '1.0.0',
          apiVersion: 9,
          main: 'plugin.js',
        }),
        code: '',
        error: null,
      },
      {
        folder: 'broken',
        manifest: JSON.stringify({
          id: 'broken',
          name: 'Broken',
          version: '1.0.0',
          apiVersion: 1,
          main: 'plugin.js',
        }),
        code: 'this is not javascript (',
        error: null,
      },
    ];
  });
  await openEditor(page);
  await expect(page.getByTestId('message')).toContainText('3 plugin(s) could not be loaded');
  await page.getByTestId('plugins-button').click();
  const panel = page.getByTestId('plugins-panel');
  await expect(panel.getByTestId('plugin-no-manifest')).toContainText('No plugin.json');
  await expect(panel.getByTestId('plugin-future')).toContainText('needs plugin API 9');
  await expect(panel.getByTestId('plugin-broken')).toContainText('Plugin "broken" failed');
});
