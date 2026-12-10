// Local only (pnpm test:packs): the roof styles of the collection (phase 15, P15-01). Prints, per
// pack, each folder under textures/roofs/ with the parts it has, so docs/behavior can record
// whether packs name their roof images like DungeonDraft's own styles (tiles, edge, ridge, hip),
// and the image size of each part.
// Prints names only: nothing of the packs is copied.
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readImageSize, IMAGE_HEADER_BYTES } from '../src/image/size';
import { openFileSource } from '../src/node/file-source';
import { listPackFiles } from '../src/node/pack-folder';
import { loadLibrary } from '../src/pack/library';
import { roofStyles } from '../src/pack/roof-styles';

const dir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';

describe.skipIf(!dir)('roof styles in the local collection', () => {
  it('lists every roof folder with its parts, missing parts and other images', async () => {
    const statuses = await loadLibrary(await listPackFiles(dir));
    const lines: string[] = [];
    let complete = 0;
    let total = 0;
    for (const s of statuses) {
      if (s.status !== 'loaded') continue;
      const styles = roofStyles(s.pack.textures);
      if (styles.length === 0) continue;
      const source = await openFileSource(join(dir, s.fileName));
      const byPath = new Map(s.pack.textures.map((t) => [t.path, t.entry]));
      try {
        for (const style of styles) {
          total++;
          if (style.missing.length === 0 && style.other.length === 0) complete++;
          const sizes: string[] = [];
          for (const [part, path] of Object.entries(style.parts)) {
            const entry = byPath.get(path);
            const size = entry
              ? readImageSize(
                  await source.read(entry.offset, Math.min(entry.size, IMAGE_HEADER_BYTES)),
                )
              : null;
            sizes.push(`${part} ${size ? `${String(size.width)}×${String(size.height)}` : '?'}`);
          }
          lines.push(
            `${s.pack.info.name} | ${style.folder} | ${sizes.join(', ')} | missing: ${
              style.missing.join(', ') || '–'
            } | other: ${style.other.map((p) => p.split('/').pop()).join(', ') || '–'}`,
          );
        }
      } finally {
        await source.close();
      }
    }
    console.log(
      [
        `Roof styles: ${String(total)}, with exactly the four parts: ${String(complete)}`,
        ...lines,
      ].join('\n'),
    );
    expect(total).toBeGreaterThanOrEqual(0);
  });
});
