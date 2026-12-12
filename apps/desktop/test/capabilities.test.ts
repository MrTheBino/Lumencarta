import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// UI-29: File → Quit did nothing, because the window may only be closed with a permission of its
// own, and the tests run in a browser. Tauri refuses a call without its permission at run time
// only, so this compares the window calls in the sources with the capability.

const root = join(import.meta.dirname, '..');
const sources = (readdirSync(join(root, 'src'), { recursive: true }) as string[])
  .filter((f) => /\.(ts|svelte)$/.test(f))
  .map((f) => readFileSync(join(root, 'src', f), 'utf8'))
  .join('\n');
const { permissions } = JSON.parse(
  readFileSync(join(root, 'src-tauri/capabilities/default.json'), 'utf8'),
) as { permissions: string[] };

/** The permission each window call needs; `onCloseRequested` destroys the window when allowed. */
const NEEDS: Record<string, string> = {
  setTitle: 'core:window:allow-set-title',
  close: 'core:window:allow-close',
  onCloseRequested: 'core:window:allow-destroy',
};

describe('window permissions', () => {
  it('every window call in the sources has its permission', () => {
    const calls = new Set(
      [...sources.matchAll(/getCurrentWindow\(\)\s*\.(\w+)/g)].map((m) => m[1] ?? ''),
    );
    expect([...calls].sort()).toEqual(Object.keys(NEEDS).sort()); // a new call: add its permission
    for (const call of calls) expect(permissions, call).toContain(NEEDS[call]);
  });
});
