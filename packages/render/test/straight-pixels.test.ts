import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { withoutWebpAlpha } from '../src/straight-pixels';

const ascii = (s: string) => [...new TextEncoder().encode(s)];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
const chunk = (name: string, data: readonly number[]) => [
  ...ascii(name),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (...chunks: readonly (readonly number[])[]) => {
  const body = chunks.flat();
  return Uint8Array.from([...ascii('RIFF'), ...le32(4 + body.length), ...ascii('WEBP'), ...body]);
};
const HEAD = chunk('VP8X', [0x10, 0, 0, 0, 1, 0, 0, 1, 0, 0]);

describe('withoutWebpAlpha', () => {
  it('keeps only the colours of a lossy WebP with alpha', () => {
    const image = [1, 2, 3, 4, 5, 6, 7];
    const file = webp(HEAD, chunk('ICCP', [9]), chunk('ALPH', [8, 8, 8]), chunk('VP8 ', image));
    expect([...withoutWebpAlpha(file)]).toEqual([...webp(chunk('VP8 ', image))]);
  });

  it('leaves every other file as it is: plain and lossless WebP, PNG, JPEG', () => {
    for (const file of [
      webp(chunk('VP8 ', Array<number>(20).fill(1))),
      webp(chunk('VP8L', Array<number>(20).fill(1))),
      webp(HEAD, chunk('VP8L', Array<number>(20).fill(1))),
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...Array<number>(40).fill(0)]),
      Uint8Array.from([0xff, 0xd8, ...Array<number>(40).fill(0)]),
    ])
      expect(withoutWebpAlpha(file)).toBe(file);
  });

  it('never fails on damaged files', () => {
    const file = webp(HEAD, chunk('ALPH', [8, 8, 8]), chunk('VP8 ', [1, 2, 3, 4]));
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.nat(file.length - 1), fc.nat(255)), { maxLength: 8 }),
        fc.nat(file.length),
        (changes, length) => {
          const damaged = file.slice(0, length);
          for (const [at, v] of changes) if (at < length) damaged[at] = v;
          expect(withoutWebpAlpha(damaged).length).toBeLessThanOrEqual(damaged.length);
        },
      ),
      { numRuns: 500 },
    );
  });
});
