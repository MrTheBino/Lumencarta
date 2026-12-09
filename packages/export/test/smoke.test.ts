import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from '../src/index';

describe('@lumencarta/export', () => {
  it('loads in Node without a window', () => {
    expect(PACKAGE_NAME).toBe('@lumencarta/export');
    expect('document' in globalThis).toBe(false);
  });
});
