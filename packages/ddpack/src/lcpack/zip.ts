import type { ByteSource } from '../pck/byte-source';
import { PackError } from '../pck/errors';
import type { PckEntry } from '../pck/reader';

/**
 * The container of a Lumencarta pack (`.lcpack`, ADR-0018): a zip archive whose files are all
 * stored without compression, so each file can be read in place by offset (like a Godot PCK).
 * Local headers carry no extra field, so a file's data starts 30 bytes plus its name after its
 * local header. Zip64 records are used when offsets pass 4 GiB.
 */

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const MAX32 = 0xffffffff;
/** DOS date 1980-01-01: a fixed, valid date, so the same files give the same pack. */
const DOS_DATE = 0x0021;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

const u64 = (v: DataView, at: number): number => Number(v.getBigUint64(at, true));

/** Reads the central directory: every file with the offset and size of its data. */
export async function readZipIndex(source: ByteSource, fileName: string): Promise<PckEntry[]> {
  const corrupt = (message: string) => new PackError('corrupt', fileName, message);
  const tailLength = Math.min(source.size, 22 + 0xffff);
  if (tailLength < 22) throw corrupt('The file is too small to be a Lumencarta pack.');
  const tail = await source.read(source.size - tailLength, tailLength);
  const tv = view(tail);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tv.getUint32(i, true) === END) {
      end = i;
      break;
    }
  if (end < 0) throw corrupt('No zip directory found: not a Lumencarta pack, or it is cut off.');
  let count = tv.getUint16(end + 10, true);
  let cdSize = tv.getUint32(end + 12, true);
  let cdOffset = tv.getUint32(end + 16, true);
  if (count === 0xffff || cdSize === MAX32 || cdOffset === MAX32) {
    const locatorAt = source.size - tailLength + end - 20;
    if (locatorAt < 0) throw corrupt('The zip64 directory locator is missing.');
    const locator = view(await source.read(locatorAt, 20));
    if (locator.getUint32(0, true) !== LOCATOR64)
      throw corrupt('The zip64 directory locator is missing.');
    const end64At = u64(locator, 8);
    if (end64At + 56 > source.size) throw corrupt('The zip64 directory is outside the file.');
    const end64 = view(await source.read(end64At, 56));
    if (end64.getUint32(0, true) !== END64) throw corrupt('The zip64 directory record is broken.');
    count = u64(end64, 32);
    cdSize = u64(end64, 40);
    cdOffset = u64(end64, 48);
  }
  if (cdOffset + cdSize > source.size) throw corrupt('The zip directory is outside the file.');
  const cd = await source.read(cdOffset, cdSize);
  const cv = view(cd);
  const entries: PckEntry[] = [];
  let at = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > cd.length || cv.getUint32(at, true) !== CENTRAL)
      throw corrupt(`Zip directory entry ${String(n + 1)} is broken.`);
    const method = cv.getUint16(at + 10, true);
    let size = cv.getUint32(at + 20, true);
    let uncompressed = cv.getUint32(at + 24, true);
    const nameLength = cv.getUint16(at + 28, true);
    const extraLength = cv.getUint16(at + 30, true);
    const commentLength = cv.getUint16(at + 32, true);
    let local = cv.getUint32(at + 42, true);
    if (at + 46 + nameLength + extraLength > cd.length)
      throw corrupt(`Zip directory entry ${String(n + 1)} is cut off.`);
    let path: string;
    try {
      path = decoder.decode(cd.subarray(at + 46, at + 46 + nameLength));
    } catch {
      throw corrupt(`Zip directory entry ${String(n + 1)} has a name that is not UTF-8.`);
    }
    // Zip64 extra field: the 64-bit values of the fields that hold 0xFFFFFFFF, in this order.
    let x = at + 46 + nameLength;
    const extraEnd = x + extraLength;
    while (x + 4 <= extraEnd) {
      const id = cv.getUint16(x, true);
      const length = cv.getUint16(x + 2, true);
      if (id === 0x0001) {
        let p = x + 4;
        if (uncompressed === MAX32 && p + 8 <= x + 4 + length) {
          uncompressed = u64(cv, p);
          p += 8;
        }
        if (size === MAX32 && p + 8 <= x + 4 + length) {
          size = u64(cv, p);
          p += 8;
        }
        if (local === MAX32 && p + 8 <= x + 4 + length) local = u64(cv, p);
      }
      x += 4 + length;
    }
    if (method !== 0)
      throw corrupt(
        `${path} is compressed; Lumencarta packs store files uncompressed. Build the pack with lumencarta-pack.`,
      );
    if (size !== uncompressed) throw corrupt(`${path}: stored size and size differ.`);
    const offset = local + 30 + encoder.encode(path).length;
    if (offset + size > source.size) throw corrupt(`${path} lies outside the file.`);
    if (!path.endsWith('/')) entries.push({ path, offset, size });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Checks that an entry's local header matches the directory (no extra field), so the computed
 * data offset is right. Lumencarta checks the first file of every pack it loads.
 */
export async function checkLocalHeader(
  source: ByteSource,
  entry: PckEntry,
  fileName: string,
): Promise<void> {
  const nameLength = encoder.encode(entry.path).length;
  const headerAt = entry.offset - 30 - nameLength;
  const header = headerAt >= 0 ? view(await source.read(headerAt, 30)) : undefined;
  if (
    header?.getUint32(0, true) !== LOCAL ||
    header.getUint16(26, true) !== nameLength ||
    header.getUint16(28, true) !== 0
  )
    throw new PackError(
      'corrupt',
      fileName,
      'This zip was not written by lumencarta-pack (its file headers differ). Build the pack with lumencarta-pack.',
    );
}

/** CRC-32 (zip polynomial). */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array, start = 0xffffffff): number {
  let c = start;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  return c >>> 0;
}

export interface ZipWriteEntry {
  readonly path: string;
  readonly size: number;
  readonly crc: number;
  /** Where the entry's local header starts. */
  readonly offset: number;
}

/** The local header of a stored file (no extra field). Files of 4 GiB or more are refused. */
export function localHeader(path: string, size: number, crc: number): Uint8Array {
  if (size >= MAX32) throw new RangeError(`${path} is 4 GiB or larger; a pack cannot hold it.`);
  const name = encoder.encode(path);
  const out = new Uint8Array(30 + name.length);
  const v = view(out);
  v.setUint32(0, LOCAL, true);
  v.setUint16(4, 45, true); // version needed (zip64 capable)
  v.setUint16(6, 0x0800, true); // UTF-8 names
  v.setUint16(8, 0, true); // stored
  v.setUint16(12, DOS_DATE, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, size, true);
  v.setUint32(22, size, true);
  v.setUint16(26, name.length, true);
  out.set(name, 30);
  return out;
}

/** The central directory and end records for `entries`, written at `cdOffset`. */
export function centralDirectory(entries: readonly ZipWriteEntry[], cdOffset: number): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const e of entries) {
    const name = encoder.encode(e.path);
    const big = e.offset >= MAX32;
    const out = new Uint8Array(46 + name.length + (big ? 12 : 0));
    const v = view(out);
    v.setUint32(0, CENTRAL, true);
    v.setUint16(4, 45, true);
    v.setUint16(6, 45, true);
    v.setUint16(8, 0x0800, true);
    v.setUint16(14, DOS_DATE, true);
    v.setUint32(16, e.crc, true);
    v.setUint32(20, e.size, true);
    v.setUint32(24, e.size, true);
    v.setUint16(28, name.length, true);
    v.setUint16(30, big ? 12 : 0, true);
    v.setUint32(42, big ? MAX32 : e.offset, true);
    out.set(name, 46);
    if (big) {
      v.setUint16(46 + name.length, 0x0001, true);
      v.setUint16(48 + name.length, 8, true);
      v.setBigUint64(50 + name.length, BigInt(e.offset), true);
    }
    parts.push(out);
  }
  const cdSize = parts.reduce((n, p) => n + p.length, 0);
  const zip64 = entries.length >= 0xffff || cdOffset + cdSize >= MAX32;
  if (zip64) {
    const end64At = cdOffset + cdSize;
    const end64 = new Uint8Array(56);
    const e = view(end64);
    e.setUint32(0, END64, true);
    e.setBigUint64(4, 44n, true);
    e.setUint16(12, 45, true);
    e.setUint16(14, 45, true);
    e.setBigUint64(24, BigInt(entries.length), true);
    e.setBigUint64(32, BigInt(entries.length), true);
    e.setBigUint64(40, BigInt(cdSize), true);
    e.setBigUint64(48, BigInt(cdOffset), true);
    const locator = new Uint8Array(20);
    const l = view(locator);
    l.setUint32(0, LOCATOR64, true);
    l.setBigUint64(8, BigInt(end64At), true);
    l.setUint32(16, 1, true);
    parts.push(end64, locator);
  }
  const end = new Uint8Array(22);
  const ev = view(end);
  ev.setUint32(0, END, true);
  ev.setUint16(8, zip64 ? 0xffff : entries.length, true);
  ev.setUint16(10, zip64 ? 0xffff : entries.length, true);
  ev.setUint32(12, zip64 ? MAX32 : cdSize, true);
  ev.setUint32(16, zip64 ? MAX32 : cdOffset, true);
  parts.push(end);
  const total = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    total.set(p, o);
    o += p.length;
  }
  return total;
}

/** A whole pack in memory (tests, small packs). Files in the given order. */
export function buildZip(files: readonly { path: string; bytes: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const entries: ZipWriteEntry[] = [];
  let offset = 0;
  for (const f of files) {
    const crc = crc32(f.bytes) ^ 0xffffffff;
    const header = localHeader(f.path, f.bytes.length, crc >>> 0);
    entries.push({ path: f.path, size: f.bytes.length, crc: crc >>> 0, offset });
    parts.push(header, f.bytes);
    offset += header.length + f.bytes.length;
  }
  parts.push(centralDirectory(entries, offset));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
