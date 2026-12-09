import { open, type FileHandle } from 'node:fs/promises';
import type { ByteSource } from '../pck/byte-source';

export interface FileByteSource extends ByteSource {
  close(): Promise<void>;
}

/** A byte source over a file on disk (Node). Opened read-only; packs are never modified. */
export async function openFileSource(path: string): Promise<FileByteSource> {
  const handle: FileHandle = await open(path, 'r');
  const { size } = await handle.stat();
  return {
    size,
    async read(offset, length) {
      const buffer = new Uint8Array(length);
      let done = 0;
      while (done < length) {
        const { bytesRead } = await handle.read(buffer, done, length - done, offset + done);
        if (bytesRead === 0) throw new RangeError(`Unexpected end of file at ${offset + done}`);
        done += bytesRead;
      }
      return buffer;
    },
    close: () => handle.close(),
  };
}
