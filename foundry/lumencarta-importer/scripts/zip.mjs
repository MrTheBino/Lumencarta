/**
 * A small reader for the stored zip of a Lumencarta scene package (`.lcscene`, ADR-0020): every
 * file is stored without compression, so its bytes are a slice of the package. Corrupt input
 * gives a `SceneFileError` with a message for the user, never a crash.
 */

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const MAX32 = 0xffffffff;

/** An error in the scene package, with a message that can be shown to the user. */
export class SceneFileError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'SceneFileError';
  }
}

/** @type {Uint32Array | undefined} */
let table;

/**
 * CRC-32 (IEEE) of the bytes, as stored in a zip.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function crc32(bytes) {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = /** @type {number} */ (table[(c ^ b) & 0xff]) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Reads every file of a stored zip.
 * @param {Uint8Array} bytes The whole package.
 * @param {string} fileName For error messages.
 * @returns {Map<string, Uint8Array>} The files by path, in the order of the zip directory.
 */
export function readStoredZip(bytes, fileName) {
  /** @param {string} message */
  const corrupt = (message) =>
    new SceneFileError(`${fileName} is not a readable Lumencarta scene: ${message}`);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw corrupt('the file is too small.');
  let end = -1;
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= lowest; i--) {
    if (v.getUint32(i, true) === END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw corrupt('no zip directory found; the file may be cut off.');
  const count = v.getUint16(end + 10, true);
  const cdSize = v.getUint32(end + 12, true);
  const cdOffset = v.getUint32(end + 16, true);
  if (count === 0xffff || cdSize === MAX32 || cdOffset === MAX32)
    throw corrupt('the package is larger than 4 GB, which this module cannot read.');
  if (cdOffset + cdSize > end) throw corrupt('the zip directory lies outside the file.');

  const decoder = new TextDecoder('utf-8', { fatal: true });
  /** @type {Map<string, Uint8Array>} */
  const files = new Map();
  let at = cdOffset;
  for (let n = 1; n <= count; n++) {
    if (at + 46 > cdOffset + cdSize || v.getUint32(at, true) !== CENTRAL)
      throw corrupt(`zip directory entry ${n} is broken.`);
    const method = v.getUint16(at + 10, true);
    const crc = v.getUint32(at + 16, true);
    const size = v.getUint32(at + 20, true);
    const uncompressed = v.getUint32(at + 24, true);
    const nameLength = v.getUint16(at + 28, true);
    const extraLength = v.getUint16(at + 30, true);
    const commentLength = v.getUint16(at + 32, true);
    const local = v.getUint32(at + 42, true);
    if (at + 46 + nameLength > cdOffset + cdSize)
      throw corrupt(`zip directory entry ${n} is cut off.`);
    let path;
    try {
      path = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    } catch {
      throw corrupt(`zip directory entry ${n} has a name that is not UTF-8.`);
    }
    at += 46 + nameLength + extraLength + commentLength;
    if (path.endsWith('/')) continue;
    if (method !== 0)
      throw corrupt(`${path} is compressed; scene packages store files as they are.`);
    if (size !== uncompressed) throw corrupt(`${path}: its two sizes differ.`);
    if (local + 30 > bytes.length || v.getUint32(local, true) !== LOCAL)
      throw corrupt(`the header of ${path} is missing.`);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (start + size > bytes.length) throw corrupt(`${path} lies outside the file.`);
    const data = bytes.subarray(start, start + size);
    if (crc32(data) !== crc) throw corrupt(`${path} is damaged (checksum mismatch).`);
    files.set(path, data);
  }
  return files;
}
