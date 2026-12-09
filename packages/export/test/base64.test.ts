import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toBase64 } from '../src/index';

describe('toBase64', () => {
  it('encodes like Node for every length remainder', () => {
    expect(toBase64(new Uint8Array([]))).toBe('');
    expect(toBase64(new Uint8Array([77]))).toBe('TQ==');
    expect(toBase64(new Uint8Array([77, 97]))).toBe('TWE=');
    expect(toBase64(new Uint8Array([77, 97, 110]))).toBe('TWFu');
  });

  it('matches Buffer for arbitrary bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
      }),
    );
  });
});
