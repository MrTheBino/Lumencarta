import { describe, expect, it } from 'vitest';
import { readImageSize } from '../src/image/size';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p)),
  );
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >>> 8) & 255];
const le24 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];

describe('readImageSize', () => {
  it('reads PNG', () => {
    const png = bytes(
      [0x89],
      'PNG',
      [0x0d, 0x0a, 0x1a, 0x0a],
      be32(13),
      'IHDR',
      be32(512),
      be32(768),
    );
    expect(readImageSize(png)).toEqual({ width: 512, height: 768 });
  });

  it('reads lossy WebP (VP8)', () => {
    const webp = bytes(
      'RIFF',
      [0, 0, 0, 0],
      'WEBP',
      'VP8 ',
      [0, 0, 0, 0],
      [0, 0, 0],
      [0x9d, 0x01, 0x2a],
      le16(256),
      le16(256),
    );
    expect(readImageSize(webp)).toEqual({ width: 256, height: 256 });
  });

  it('reads lossless WebP (VP8L)', () => {
    const w = 295 - 1;
    const h = 200 - 1;
    const bits = (w | (h << 14)) >>> 0;
    const webp = bytes(
      'RIFF',
      [0, 0, 0, 0],
      'WEBP',
      'VP8L',
      [0, 0, 0, 0],
      [0x2f],
      [bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255],
      [0, 0, 0, 0, 0],
    );
    expect(readImageSize(webp)).toEqual({ width: 295, height: 200 });
  });

  it('reads extended WebP (VP8X)', () => {
    const webp = bytes(
      'RIFF',
      [0, 0, 0, 0],
      'WEBP',
      'VP8X',
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      le24(1023),
      le24(511),
    );
    expect(readImageSize(webp)).toEqual({ width: 1024, height: 512 });
  });

  it('reads JPEG start-of-frame after other segments', () => {
    const jpeg = bytes(
      [0xff, 0xd8],
      [0xff, 0xe0],
      [0, 4],
      [0, 0],
      [0xff, 0xc0],
      [0, 17],
      [8],
      [0x01, 0x2c],
      [0x01, 0x90],
      [3, 0, 0, 0],
    );
    expect(readImageSize(jpeg)).toEqual({ width: 400, height: 300 });
  });

  it('returns null for unknown, truncated or broken data', () => {
    expect(readImageSize(bytes('GIF89a', [0, 0, 0, 0]))).toBeNull();
    expect(readImageSize(new Uint8Array(3))).toBeNull();
    expect(
      readImageSize(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'ALPH', new Array<number>(20).fill(0))),
    ).toBeNull();
    expect(
      readImageSize(bytes([0xff, 0xd8], [0x00, 0x00], new Array<number>(20).fill(0))),
    ).toBeNull();
  });
});
