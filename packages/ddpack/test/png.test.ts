import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readImageSize } from '../src/image/size';
import { encodePng, testImage } from '../src/testing/png';

function idat(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset);
  let p = 8;
  while (p < png.length) {
    const length = view.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    if (type === 'IDAT') return png.subarray(p + 8, p + 8 + length);
    p += 12 + length;
  }
  throw new Error('no IDAT');
}

describe('encodePng (test image helper)', () => {
  it('writes a PNG whose pixel data standard zlib can inflate', () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128]);
    const png = encodePng(2, 1, rgba);
    expect(readImageSize(png)).toEqual({ width: 2, height: 1 });
    expect([...inflateSync(idat(png))]).toEqual([0, ...rgba]);
  });

  it('handles images larger than one stored deflate block', () => {
    const png = testImage(300, 300, [10, 20, 30]);
    expect(readImageSize(png)).toEqual({ width: 300, height: 300 });
    expect(inflateSync(idat(png)).length).toBe(300 * (1 + 300 * 4));
  });

  it('rejects a pixel buffer of the wrong size', () => {
    expect(() => encodePng(2, 2, new Uint8Array(4))).toThrow(RangeError);
  });
});
