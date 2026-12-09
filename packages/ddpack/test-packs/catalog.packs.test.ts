// Local only (pnpm test:packs): performance of the catalog on the whole collection
// (phase 2 targets). Uses a temporary index cache; results are printed for docs/behavior.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Catalog } from '../src/catalog/catalog';
import { directoryIndexCache, listPackFiles } from '../src/node/pack-folder';
import { loadLibrary, type PackStatus } from '../src/pack/library';
import type { PackContents } from '../src/pack/types';

const dir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';
let cacheDir = '';
afterAll(async () => {
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

const loaded = (s: PackStatus[]): PackContents[] =>
  s.flatMap((x) => (x.status === 'loaded' ? [x.pack] : []));
const mb = () => process.memoryUsage().heapUsed / 1024 / 1024;

describe.skipIf(!dir)('catalog performance on the local collection', () => {
  it('cold and warm loads, catalog build and search times', async () => {
    cacheDir = await mkdtemp(join(tmpdir(), 'lumencarta-index-'));
    const cache = directoryIndexCache(cacheDir);
    const files = await listPackFiles(dir);

    let t = performance.now();
    const cold = await loadLibrary(files, { cache });
    const coldS = (performance.now() - t) / 1000;

    t = performance.now();
    const warm = await loadLibrary(files, { cache });
    const warmS = (performance.now() - t) / 1000;
    expect(warm.map((s) => s.status)).toEqual(cold.map((s) => s.status));

    const before = mb();
    t = performance.now();
    const catalog = new Catalog(loaded(warm));
    const buildMs = performance.now() - t;
    const heap = mb() - before;

    const searches: [string, () => unknown][] = [
      ['text "chest"', () => catalog.search({ text: 'chest' })],
      [
        'text "wood table" objects',
        () => catalog.search({ text: 'wood table', kinds: ['objects'] }),
      ],
      ['tag filter', () => catalog.search({ tags: ['Colorable'] })],
      ['no filter, page 100', () => catalog.search({ offset: 5000, limit: 50 })],
    ];
    const timings = searches.map(([label, run]) => {
      const s = performance.now();
      run();
      return `${label} ${(performance.now() - s).toFixed(0)} ms`;
    });
    console.log(
      `packs: ${files.length}; assets: ${catalog.size}\n` +
        `cold load ${coldS.toFixed(1)} s, warm load ${warmS.toFixed(2)} s, catalog build ${buildMs.toFixed(0)} ms, catalog heap ≈ ${heap.toFixed(0)} MB\n` +
        `search: ${timings.join('; ')}\n` +
        `chest results: ${String(catalog.search({ text: 'chest' }).total)}`,
    );
    expect(warmS).toBeLessThan(coldS);
  }, 300_000);
});
