import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { PlannedFile } from '../src/draft/plan';
import { writePackPlan } from '../src/node/lcpack-write';

const encoder = new TextEncoder();

/**
 * ADR-0022: Node and the app (Rust, `apps/desktop/src-tauri/src/pack_write.rs`) write the same
 * bytes for the same plan. Both tests write this plan and assert the same hash.
 */
it('writes the cross-check plan to the bytes the Rust writer gives', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lc-cross-'));
  try {
    const image = join(dir, 'a.png');
    await writeFile(
      image,
      Uint8Array.from({ length: 5000 }, (_, i) => i % 256),
    );
    const plan: PlannedFile[] = [
      { path: 'pack.json', type: 'bytes', bytes: encoder.encode('{"format":"lumencarta-pack"}\n') },
      { path: 'tags.json', type: 'bytes', bytes: encoder.encode('{"tags":{}}\n') },
      { path: 'textures/objects/a_1x1.png', type: 'file', file: image },
    ];
    const out = join(dir, 'x.lcpack');
    await writePackPlan(plan, out);
    const hash = createHash('sha256')
      .update(await readFile(out))
      .digest('hex');
    expect(hash).toBe('5388bc6700bb9a72a30a1484245f6821bdf012129adafa8c420854410134f8d6');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
