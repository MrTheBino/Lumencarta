import { open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { centralDirectory, crc32, localHeader, type ZipWriteEntry } from '../lcpack/zip';

export interface BuildResult {
  readonly files: number;
  readonly images: number;
  readonly bytes: number;
}

/** All files below `dir` (no hidden ones), as pack paths with forward slashes, sorted. */
async function walk(dir: string, root = dir): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const full = join(dir, d.name);
    if (d.isDirectory()) out.push(...(await walk(full, root)));
    else if (d.isFile()) out.push(relative(root, full).split(sep).join('/'));
  }
  return out.sort();
}

/**
 * Builds a Lumencarta pack (`.lcpack`, ADR-0018) from a folder: `pack.json` first, then every
 * other file, stored uncompressed. Files are read one at a time, so packs larger than memory work.
 * The file is written next to `outFile` and renamed when complete.
 */
export async function buildPackFolder(
  folder: string,
  outFile: string,
  onProgress?: (done: number, total: number) => void,
): Promise<BuildResult> {
  const files = await walk(folder);
  if (!files.includes('pack.json'))
    throw new Error(
      `${folder} has no pack.json. It needs: {"format": "lumencarta-pack", "formatVersion": 1, "id", "name", "version", "author", "license"}.`,
    );
  const ordered = ['pack.json', ...files.filter((f) => f !== 'pack.json')];
  const tmp = `${outFile}.tmp`;
  const handle = await open(tmp, 'w');
  const entries: ZipWriteEntry[] = [];
  let offset = 0;
  try {
    for (const [i, path] of ordered.entries()) {
      const bytes = new Uint8Array(await readFile(join(folder, ...path.split('/'))));
      const crc = (crc32(bytes) ^ 0xffffffff) >>> 0;
      const header = localHeader(path, bytes.length, crc);
      await handle.write(header);
      await handle.write(bytes);
      entries.push({ path, size: bytes.length, crc, offset });
      offset += header.length + bytes.length;
      onProgress?.(i + 1, ordered.length);
    }
    const directory = centralDirectory(entries, offset);
    await handle.write(directory);
    offset += directory.length;
  } catch (error) {
    await handle.close();
    await rm(tmp, { force: true });
    throw error;
  }
  await handle.close();
  await rename(tmp, outFile);
  const images = ordered.filter((p) => /^textures\/.+\.(png|webp|jpe?g)$/i.test(p)).length;
  return { files: ordered.length, images, bytes: (await stat(outFile)).size };
}
