// Local only (pnpm test:packs): how the collection marks its colourable images (phase 17, P17-01).
// Prints counts per sign, so docs/behavior can say whether all three are needed. Nothing of the
// packs is copied.
import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/catalog/catalog';
import { listPackFiles } from '../src/node/pack-folder';
import { loadLibrary } from '../src/pack/library';

const dir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';

describe.skipIf(!dir)('colourable images in the local collection', () => {
  it('counts them by tag, path and tileset type, and the packs with limits of their own', async () => {
    const packs = (await loadLibrary(await listPackFiles(dir))).flatMap((s) =>
      s.status === 'loaded' ? [s.pack] : [],
    );
    const catalog = new Catalog(packs);
    const count = { tag: 0, pathOnly: 0, tilesetOnly: 0, total: 0 };
    let unused = 0;
    for (const pack of packs) {
      const tagged = new Set(
        [...pack.tags].filter(([t]) => /^colou?rable$/i.test(t)).flatMap(([, paths]) => paths),
      );
      for (const t of pack.textures) {
        if (!catalog.colorLimits(pack.info.id, t.path)) continue;
        count.total++;
        if (tagged.has(t.path)) count.tag++;
        else if (/colou?rable/i.test(t.path)) count.pathOnly++;
        else count.tilesetOnly++;
      }
      if (pack.colorLimits && ![...tagged].length) unused++;
    }
    console.log(
      `${String(packs.length)} packs, colourable images: ${JSON.stringify(count)}; ` +
        `${String(packs.filter((p) => p.colorLimits).length)} packs with limits of their own (${String(unused)} without tagged images)`,
    );
    expect(count.tag).toBeGreaterThan(1000);
    // Every sign finds images the others miss: none of them can be left out.
    expect(count.pathOnly).toBeGreaterThan(0);
    expect(count.tilesetOnly).toBeGreaterThan(0);
  });
});
