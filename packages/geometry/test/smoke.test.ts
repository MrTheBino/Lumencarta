import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from '../src/index';

describe('@lumencarta/geometry', () => {
  it('loads in Node without a window', () => {
    expect(PACKAGE_NAME).toBe('@lumencarta/geometry');
    expect('document' in globalThis).toBe(false);
  });
});
