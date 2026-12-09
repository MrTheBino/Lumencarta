import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from '../src/index';

describe('@lumencarta/plugin-api', () => {
  it('loads in Node without a window', () => {
    expect(PACKAGE_NAME).toBe('@lumencarta/plugin-api');
    expect('document' in globalThis).toBe(false);
  });
});
