// Local only (pnpm test:packs): loads the whole pack collection like the app does.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openFileSource } from '../src/node/file-source';
import { loadLibrary, type PackFile, type PackStatus } from '../src/pack/library';

const dir = process.env['LUMENCARTA_PACKS_DIR'] ?? '';
const names = dir ? readdirSync(dir).filter((f) => f.endsWith('.dungeondraft_pack')) : [];
const files: PackFile[] = names.map((fileName) => ({
  fileName,
  open: () => openFileSource(join(dir, fileName)),
}));

/** Phase 2 acceptance packs (Q-017) – present in the maintainer's collection. */
const ACCEPTANCE = [
  'FA_Objects_B_v3.81.dungeondraft_pack',
  'Skronts-Crypts.dungeondraft_pack',
  'HellScape - Military.dungeondraft_pack',
];
const MUST_REFUSE = 'PeaPu_Tokens_Cyberpunk_01_Policing.dungeondraft_pack';

describe.skipIf(files.length === 0)('loading the local pack collection', () => {
  let statuses: PackStatus[] = [];

  it('loads every pack without a crash and reports each one', async () => {
    const started = performance.now();
    statuses = await loadLibrary(files);
    const seconds = (performance.now() - started) / 1000;
    expect(statuses).toHaveLength(files.length);
    const count = (s: PackStatus['status']) => statuses.filter((x) => x.status === s).length;
    console.log(
      `${files.length} packs in ${seconds.toFixed(1)} s: ${count('loaded')} loaded, ${count('refused')} refused, ${count('duplicate')} duplicate, ${count('error')} errors`,
    );
    for (const s of statuses) {
      if (s.status === 'loaded') {
        console.log(
          `  loaded ${s.fileName}: ${s.pack.textures.length} textures, ${s.pack.tags.size} tags, ${s.pack.sets.size} sets${s.pack.warnings.length ? `, warnings: ${s.pack.warnings.join(' | ')}` : ''}`,
        );
      } else {
        console.log(`  ${s.status} ${s.message}`);
      }
    }
  });

  it.each(ACCEPTANCE.filter((n) => names.includes(n)))(
    'acceptance pack %s loads without errors or warnings',
    (name) => {
      const s = statuses.find((x) => x.fileName === name);
      expect(s?.status).toBe('loaded');
      if (s?.status === 'loaded') {
        expect(s.pack.warnings).toEqual([]);
        expect(s.pack.textures.length).toBeGreaterThan(0);
      }
    },
  );

  it.skipIf(!names.includes(MUST_REFUSE))(
    'refuses the pack that forbids third-party software (Q-016)',
    () => {
      expect(statuses.find((x) => x.fileName === MUST_REFUSE)?.status).toBe('refused');
    },
  );
});
