import type { Area } from '@lumencarta/geometry';
import { describe, expect, it } from 'vitest';
import { ShadowStore } from '../src/shadow-store';

const area = (x: number): Area => [
  {
    outer: [
      { x, y: 0 },
      { x: x + 1, y: 0 },
      { x, y: 1 },
    ],
    holes: [],
  },
];

describe('shadows shared between light maps', () => {
  /** One pass over objects with these keys; returns how many shadows were computed. */
  const pass = (store: ShadowStore, keys: readonly string[], loading = false) => {
    let made = 0;
    store.begin();
    for (const key of keys)
      expect(
        store.shadow(key, () => {
          made++;
          return area(Number(key));
        }),
      ).toEqual(area(Number(key)));
    if (loading) store.incomplete();
    store.end();
    return made;
  };

  it('computes a shadow once for every light map that needs it', () => {
    const store = new ShadowStore();
    expect(pass(store, ['1', '2', '3'])).toBe(3);
    expect(pass(store, ['1', '2', '3'])).toBe(0);
    expect(pass(store, ['1', '2', '4'])).toBe(1);
    expect(pass(store, ['5', '5'])).toBe(1); // twice the same within one pass
  });

  it('keeps only what the last pass used', () => {
    const store = new ShadowStore();
    for (let i = 0; i < 100; i++) pass(store, [String(i), 'x'.length.toString()]);
    expect(store.size).toBe(2);
  });

  it('keeps the earlier shadows while outlines are still loading', () => {
    const store = new ShadowStore();
    pass(store, ['1', '2']);
    expect(pass(store, ['3'], true)).toBe(1);
    expect(store.size).toBe(3);
    expect(pass(store, ['1', '2', '3'])).toBe(0);
  });
});
