import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import { openEditor } from './scenes';

/** The example plugins in plugins/, bundled like `pnpm build:plugins`, loaded by the editor. */
const examples = join(import.meta.dirname, '../../../plugins');

export async function openWithExamples(page: Page): Promise<void> {
  const sources = await Promise.all(
    ['export-json', 'random-traps', 'template'].map(async (folder) => {
      const bundled = await build({
        entryPoints: [join(examples, folder, 'src/index.ts')],
        bundle: true,
        format: 'iife',
        platform: 'neutral',
        mainFields: ['module', 'main'],
        write: false,
        logLevel: 'silent',
      });
      return {
        folder,
        manifest: await readFile(join(examples, folder, 'plugin.json'), 'utf8'),
        code: bundled.outputFiles[0]?.text ?? '',
        error: null,
      };
    }),
  );
  await page.addInitScript((list) => {
    window.__lumencartaTestPlugins = list;
  }, sources);
  await openEditor(page);
}
