import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IndexCache } from '../catalog/index-cache';
import type { PackFile } from '../pack/library';
import { openFileSource } from './file-source';

/**
 * All pack files in `dir` (not recursive): DungeonDraft's `.dungeondraft_pack` and Lumencarta's
 * `.lcpack` (ADR-0018), with stamps for the index cache.
 */
export async function listPackFiles(dir: string): Promise<PackFile[]> {
  const names = (await readdir(dir)).filter((n) => /\.(dungeondraft_pack|lcpack)$/i.test(n));
  return Promise.all(
    names.map(async (fileName) => {
      const path = join(dir, fileName);
      const info = await stat(path);
      return {
        fileName,
        stamp: `${info.size}@${Math.round(info.mtimeMs)}`,
        open: () => openFileSource(path),
      };
    }),
  );
}

/** Index cache in a directory: one JSON file per key (hashed). Writes are atomic. */
export function directoryIndexCache(dir: string): IndexCache {
  const fileFor = (key: string) =>
    join(dir, `${createHash('sha256').update(key).digest('hex')}.json`);
  return {
    async get(key) {
      try {
        return await readFile(fileFor(key), 'utf8');
      } catch {
        return null;
      }
    },
    async set(key, value) {
      await mkdir(dir, { recursive: true });
      const file = fileFor(key);
      await writeFile(`${file}.tmp`, value, 'utf8');
      await rename(`${file}.tmp`, file);
    },
  };
}
