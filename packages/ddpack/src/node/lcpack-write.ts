import { open, readFile, rename, rm, stat, type FileHandle } from 'node:fs/promises';
import type { PlannedFile } from '../draft/plan';
import { centralDirectory, crc32, localHeader, type ZipWriteEntry } from '../lcpack/zip';
import type { BuildResult } from './lcpack-build';

/**
 * Writes a planned pack (ADR-0022) to `outFile`, one file at a time: generated files from their
 * bytes, user files from disk, entries of the opened pack copied byte for byte from `openedFile`.
 * The pack goes to `<outFile>.tmp` and is renamed when complete, so a failed save never leaves a
 * broken pack and saving over the opened pack is safe.
 */
export async function writePackPlan(
  plan: readonly PlannedFile[],
  outFile: string,
  openedFile: string | null = null,
  onProgress?: (done: number, total: number) => void,
): Promise<BuildResult> {
  const tmp = `${outFile}.tmp`;
  const old: FileHandle | null = openedFile === null ? null : await open(openedFile, 'r');
  const handle = await open(tmp, 'w');
  const entries: ZipWriteEntry[] = [];
  let offset = 0;
  try {
    for (const [i, f] of plan.entries()) {
      const bytes = await bytesOf(f, old);
      const crc = (crc32(bytes) ^ 0xffffffff) >>> 0;
      const header = localHeader(f.path, bytes.length, crc);
      await handle.write(header);
      await handle.write(bytes);
      entries.push({ path: f.path, size: bytes.length, crc, offset });
      offset += header.length + bytes.length;
      onProgress?.(i + 1, plan.length);
    }
    await handle.write(centralDirectory(entries, offset));
  } catch (error) {
    await handle.close();
    await old?.close();
    await rm(tmp, { force: true });
    throw error;
  }
  await handle.close();
  await old?.close();
  await rename(tmp, outFile);
  const images = plan.filter((f) => /^textures\/.+\.(png|webp|jpe?g)$/i.test(f.path)).length;
  return { files: plan.length, images, bytes: (await stat(outFile)).size };
}

async function bytesOf(f: PlannedFile, old: FileHandle | null): Promise<Uint8Array> {
  if (f.type === 'bytes') return f.bytes;
  if (f.type === 'file') {
    try {
      return new Uint8Array(await readFile(f.file));
    } catch (error) {
      throw new Error(
        `Cannot read "${f.file}" for ${f.path}: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
  if (!old) throw new Error(`${f.path} comes from the opened pack, but no pack file was given.`);
  const bytes = new Uint8Array(f.size);
  const { bytesRead } = await old.read(bytes, 0, f.size, f.offset);
  if (bytesRead !== f.size)
    throw new Error(`The opened pack ended early while copying ${f.path}; was it changed on disk?`);
  return bytes;
}
