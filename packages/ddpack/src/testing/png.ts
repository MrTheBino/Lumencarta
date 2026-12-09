/**
 * Minimal PNG encoder (RGBA, uncompressed deflate) for self-made test images. No dependencies,
 * works in Node and the browser.
 */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (rgba.length !== width * height * 4)
    throw new RangeError('rgba must have width × height × 4 bytes');
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (1 + width * 4) + 1);
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibStored(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** A test image: filled rectangle with a darker border and a diagonal, so rotation is visible. */
export function testImage(
  width: number,
  height: number,
  rgb: readonly [number, number, number],
  /** Opacity of every pixel (pack terrain textures are often mostly transparent). */
  alpha = 255,
): Uint8Array {
  const px = new Uint8Array(width * height * 4);
  const border = Math.max(2, Math.round(Math.min(width, height) / 16));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const edge = x < border || y < border || x >= width - border || y >= height - border;
      const diagonal = Math.abs(x / width - y / height) < border / Math.max(width, height);
      const k = edge || diagonal ? 0.45 : 1;
      px[i] = Math.round(rgb[0] * k);
      px[i + 1] = Math.round(rgb[1] * k);
      px[i + 2] = Math.round(rgb[2] * k);
      px[i + 3] = alpha;
    }
  }
  return encodePng(width, height, px);
}

function zlibStored(data: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let p = 0; p < data.length || p === 0; p += 65535) {
    const part = data.subarray(p, Math.min(p + 65535, data.length));
    const header = new Uint8Array(5);
    header[0] = p + 65535 >= data.length ? 1 : 0;
    header[1] = part.length & 255;
    header[2] = part.length >>> 8;
    header[3] = ~part.length & 255;
    header[4] = (~part.length >>> 8) & 255;
    blocks.push(header, part);
    if (data.length === 0) break;
  }
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, ((b << 16) | a) >>> 0);
  blocks.push(adler);
  return concat(blocks);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}
