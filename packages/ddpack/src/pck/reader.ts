import type { ByteSource } from './byte-source';
import { PackError } from './errors';

/** One file inside a pack. `path` is relative to `res://`, e.g. `packs/abc/pack.json`. */
export interface PckEntry {
  readonly path: string;
  readonly offset: number;
  readonly size: number;
}

export interface PckIndex {
  readonly formatVersion: number;
  /** Godot version that wrote the pack, e.g. "3.4.2". */
  readonly godotVersion: string;
  readonly entries: readonly PckEntry[];
}

const MAGIC = 0x43504447; // "GDPC" little-endian
const HEADER_SIZE = 4 + 16 + 16 * 4 + 4; // magic, versions, reserved, file count
/** Smallest possible entry: path length, empty path, offset, size, md5. */
const MIN_ENTRY_SIZE = 4 + 0 + 8 + 8 + 16;
/** Longest accepted path inside a pack. Real packs stay far below. */
const MAX_PATH_BYTES = 4096;
/** The file table is read in chunks of this size. */
const CHUNK = 1 << 20;

const decoder = new TextDecoder('utf-8');

/**
 * Reads the file table of a Godot PCK (format 1, used by DungeonDraft packs).
 * Never reads the file data; checks every length and offset against the file size.
 *
 * @throws PackError for anything that is not a valid format 1 pack.
 */
export async function readPckIndex(source: ByteSource, packName: string): Promise<PckIndex> {
  const reader = new ChunkedReader(source, packName);
  if (source.size < HEADER_SIZE) {
    throw new PackError(
      'not_a_pack',
      packName,
      `File is too small to be a pack (${source.size} bytes).`,
    );
  }
  const magic = await reader.u32();
  if (magic !== MAGIC) {
    throw new PackError(
      'not_a_pack',
      packName,
      'Not a DungeonDraft pack (missing "GDPC" signature).',
    );
  }
  const formatVersion = await reader.u32();
  const major = await reader.u32();
  const minor = await reader.u32();
  const patch = await reader.u32();
  if (formatVersion !== 1) {
    throw new PackError(
      'unsupported_version',
      packName,
      `Pack format ${formatVersion} is not supported (only format 1, written by Godot 3, is). The pack may come from a newer DungeonDraft.`,
    );
  }
  await reader.skip(16 * 4);
  const count = await reader.u32();
  const maxCount = Math.floor((source.size - HEADER_SIZE) / MIN_ENTRY_SIZE);
  if (count > maxCount) {
    throw new PackError(
      'corrupt',
      packName,
      `The file table claims ${count} files, more than the file can hold. The file may be incomplete (interrupted download) or damaged.`,
    );
  }

  const entries: PckEntry[] = [];
  for (let i = 0; i < count; i++) {
    const pathLength = await reader.u32();
    if (pathLength > MAX_PATH_BYTES) {
      throw new PackError(
        'corrupt',
        packName,
        `Entry ${i} has an implausible path length (${pathLength} bytes).`,
      );
    }
    const rawPath = await reader.bytes(pathLength);
    const offset = await reader.u64(`entry ${i} offset`);
    const size = await reader.u64(`entry ${i} size`);
    await reader.skip(16); // MD5, not checked
    if (offset + size > source.size) {
      throw new PackError(
        'corrupt',
        packName,
        `Entry ${i} points outside the file (offset ${offset}, size ${size}).`,
      );
    }
    entries.push({ path: normalisePath(rawPath), offset, size });
  }
  return { formatVersion, godotVersion: `${major}.${minor}.${patch}`, entries };
}

/** Reads the data of one entry. */
export async function readEntry(
  source: ByteSource,
  entry: PckEntry,
  packName: string,
): Promise<Uint8Array> {
  try {
    return await source.read(entry.offset, entry.size);
  } catch (error) {
    throw new PackError(
      'io',
      packName,
      `Cannot read "${entry.path}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function normalisePath(raw: Uint8Array): string {
  let end = raw.length;
  while (end > 0 && raw[end - 1] === 0) end--;
  const text = decoder.decode(raw.subarray(0, end));
  return text.startsWith('res://') ? text.slice('res://'.length) : text;
}

/** Sequential reads over a ByteSource, fetching large chunks at a time. */
class ChunkedReader {
  #buffer: Uint8Array = new Uint8Array(0);
  #bufferStart = 0;
  #position = 0;

  constructor(
    private readonly source: ByteSource,
    private readonly packName: string,
  ) {}

  async u32(): Promise<number> {
    const b = await this.bytes(4);
    return new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true);
  }

  async u64(what: string): Promise<number> {
    const b = await this.bytes(8);
    const value = new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0, true);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new PackError(
        'corrupt',
        this.packName,
        `${what} is out of range (${value.toString()}).`,
      );
    }
    return Number(value);
  }

  async skip(length: number): Promise<void> {
    await this.bytes(length);
  }

  async bytes(length: number): Promise<Uint8Array> {
    if (this.#position + length > this.source.size) {
      throw new PackError(
        'truncated',
        this.packName,
        `The file ends early (needed ${length} bytes at ${this.#position}).`,
      );
    }
    const end = this.#position + length;
    if (this.#position < this.#bufferStart || end > this.#bufferStart + this.#buffer.length) {
      const chunkLength = Math.min(Math.max(CHUNK, length), this.source.size - this.#position);
      try {
        this.#buffer = await this.source.read(this.#position, chunkLength);
      } catch (error) {
        throw new PackError(
          'io',
          this.packName,
          `Cannot read the file: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      this.#bufferStart = this.#position;
    }
    const start = this.#position - this.#bufferStart;
    this.#position = end;
    return this.#buffer.subarray(start, start + length);
  }
}
