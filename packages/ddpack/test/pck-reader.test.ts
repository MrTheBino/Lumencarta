import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { memorySource, type ByteSource } from '../src/pck/byte-source';
import { PackError } from '../src/pck/errors';
import { readEntry, readPckIndex } from '../src/pck/reader';
import { buildPck } from '../src/testing/build-pack';

/**
 * Hand-written from the Godot 3 PCK format 1 description, independent of buildPck:
 * one file "res://a.txt" (path padded to 12 bytes) with the content "hi".
 */
// prettier-ignore
const HAND_MADE = new Uint8Array([
  0x47, 0x44, 0x50, 0x43,             // "GDPC"
  1, 0, 0, 0,                         // pack format 1
  3, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, // Godot 3.2.1
  ...new Array<number>(64).fill(0),   // reserved
  1, 0, 0, 0,                         // 1 file
  12, 0, 0, 0,                        // path length (padded)
  ...Array.from('res://a.txt', (c) => c.charCodeAt(0)), 0,
  136, 0, 0, 0, 0, 0, 0, 0,           // offset = 88 header + 48 entry
  2, 0, 0, 0, 0, 0, 0, 0,             // size
  ...new Array<number>(16).fill(0),   // md5
  0x68, 0x69,                         // "hi"
]);

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('readPckIndex', () => {
  it('reads a hand-made format 1 pack', async () => {
    const source = memorySource(HAND_MADE);
    const index = await readPckIndex(source, 'hand.dungeondraft_pack');
    expect(index).toEqual({
      formatVersion: 1,
      godotVersion: '3.2.1',
      entries: [{ path: 'a.txt', offset: 136, size: 2 }],
    });
    const entry = index.entries[0];
    if (!entry) throw new Error('fixture');
    expect(text(await readEntry(source, entry, 'hand'))).toBe('hi');
  });

  it('the test builder produces exactly the hand-made bytes', () => {
    expect(buildPck([{ path: 'a.txt', data: 'hi' }], [3, 2, 1])).toEqual(HAND_MADE);
  });

  it('reads many files across chunk boundaries', async () => {
    const files = Array.from({ length: 3000 }, (_, i) => ({
      path: `packs/x/textures/objects/item_${i}.png`,
      data: `#${i}`,
    }));
    const source = memorySource(buildPck(files));
    const index = await readPckIndex(source, 'big');
    expect(index.entries).toHaveLength(3000);
    const last = index.entries[2999];
    if (!last) throw new Error('fixture');
    expect(last.path).toBe('packs/x/textures/objects/item_2999.png');
    expect(text(await readEntry(source, last, 'big'))).toBe('#2999');
  });

  it.each([
    ['not_a_pack', new Uint8Array(10), /too small/],
    ['not_a_pack', new Uint8Array(200), /missing "GDPC"/],
    [
      'unsupported_version',
      (() => {
        const b = HAND_MADE.slice();
        b[4] = 2;
        return b;
      })(),
      /format 2 is not supported/,
    ],
    [
      'corrupt',
      (() => {
        const b = HAND_MADE.slice();
        b[84] = 0xff;
        b[85] = 0xff;
        return b;
      })(),
      /claims \d+ files/,
    ],
    [
      'corrupt',
      (() => {
        const b = HAND_MADE.slice();
        b[88] = 0xff;
        b[89] = 0xff;
        return b;
      })(),
      /implausible path length/,
    ],
    [
      'corrupt',
      (() => {
        const b = HAND_MADE.slice();
        b[104] = 200;
        return b;
      })(),
      /points outside the file/,
    ],
    [
      'corrupt',
      (() => {
        const b = HAND_MADE.slice();
        b[111] = 0xff;
        return b;
      })(),
      /out of range/,
    ],
    ['corrupt', HAND_MADE.slice(0, 120), /may be incomplete/],
    // The table passes the count check but is cut inside the entry:
    ['truncated', HAND_MADE.slice(0, 130), /ends early/],
  ] as const)('%s: %s', async (code, bytes, message) => {
    const error = await readPckIndex(memorySource(bytes), 'bad.dungeondraft_pack').catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PackError);
    expect(error).toMatchObject({ code });
    expect((error as PackError).message).toMatch(/^bad\.dungeondraft_pack: /);
    expect((error as PackError).message).toMatch(message);
  });

  it('wraps read failures of the source as io errors', async () => {
    const failing: ByteSource = { size: 1000, read: () => Promise.reject(new Error('disk gone')) };
    await expect(readPckIndex(failing, 'p')).rejects.toMatchObject({
      code: 'io',
      message: 'p: Cannot read the file: disk gone',
    });
    await expect(readEntry(failing, { path: 'x', offset: 0, size: 1 }, 'p')).rejects.toMatchObject({
      code: 'io',
    });
  });

  it('memorySource rejects reads outside its bytes', async () => {
    await expect(memorySource(new Uint8Array(4)).read(2, 4)).rejects.toThrow(RangeError);
  });
});

describe('fuzzing (CLAUDE.md: corrupt input never crashes, always a clear error)', () => {
  const valid = buildPck([
    { path: 'packs/mini/pack.json', data: '{"id":"mini"}' },
    { path: 'packs/mini/textures/objects/a.png', data: new Uint8Array(40) },
  ]);

  async function survives(bytes: Uint8Array): Promise<void> {
    try {
      const index = await readPckIndex(memorySource(bytes), 'fuzz');
      for (const e of index.entries) {
        expect(e.offset + e.size).toBeLessThanOrEqual(bytes.length);
      }
    } catch (error) {
      expect(error).toBeInstanceOf(PackError);
    }
  }

  it('random bytes', async () => {
    await fc.assert(fc.asyncProperty(fc.uint8Array({ maxLength: 400 }), survives), {
      numRuns: 2000,
    });
  });

  it('random bytes behind a valid header', async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 400 }), (tail) => {
        const b = new Uint8Array(84 + tail.length);
        b.set(valid.subarray(0, 84));
        b.set(tail, 84);
        return survives(b);
      }),
      { numRuns: 2000 },
    );
  });

  it('flipped bytes and truncations of a valid pack', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            at: fc.nat({ max: valid.length - 1 }),
            value: fc.integer({ min: 0, max: 255 }),
          }),
          { maxLength: 6 },
        ),
        fc.nat({ max: valid.length }),
        (flips, cut) => {
          const b = valid.slice(0, Math.max(cut, 1));
          for (const f of flips) if (f.at < b.length) b[f.at] = f.value;
          return survives(b);
        },
      ),
      { numRuns: 3000 },
    );
  });
});
