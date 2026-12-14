import { describe, expect, it } from 'vitest';
import { BUILTIN_GRADIENTS } from '@lumencarta/core';
import { DEFAULT_SETTINGS, localSettingsHost, parseSettings } from '../src/editor/settings';

describe('app settings', () => {
  it('have defaults for everything', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      autosaveMinutes: 2,
      newMap: { widthCells: 30, heightCells: 20, cellSizePx: 256 },
      gridAtStart: true,
      snapAtStart: false,
      floorBelow: true,
      webpQuality: 90,
      gradients: [],
      recentMaps: [],
    });
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('keep valid values and replace only the broken ones', () => {
    expect(
      parseSettings({
        autosaveMinutes: 0,
        newMap: { widthCells: 40, heightCells: -3, cellSizePx: 140 },
        gridAtStart: 'yes',
        snapAtStart: true,
        floorBelow: 'no',
      }),
    ).toEqual({
      autosaveMinutes: 0,
      newMap: { widthCells: 40, heightCells: 20, cellSizePx: 140 },
      gridAtStart: true,
      snapAtStart: true,
      floorBelow: true,
      webpQuality: 90,
      gradients: [],
      recentMaps: [],
    });
    expect(parseSettings({ floorBelow: false }).floorBelow).toBe(false);
    expect(parseSettings({ autosaveMinutes: 99, newMap: 'x' })).toMatchObject({
      autosaveMinutes: 2,
      newMap: { widthCells: 30 },
    });
  });

  it('survive a round trip through the browser store', async () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => items.set(k, v),
    } as unknown as Storage;
    const host = localSettingsHost(storage);
    expect(await host.load()).toBeNull();
    const next = { ...DEFAULT_SETTINGS, autosaveMinutes: 5 };
    await host.save(next);
    expect(parseSettings(await host.load())).toEqual(next);
    items.set('lumencarta.settings', '{');
    expect(await host.load()).toBeNull();
  });

  it('keep the quality of the last export, within its range (Q-175)', () => {
    for (const good of [1, 75, 100, 'lossless'])
      expect(parseSettings({ webpQuality: good }).webpQuality).toBe(good);
    for (const bad of [0, 101, 80.5, 'best', null])
      expect(parseSettings({ webpQuality: bad }).webpQuality).toBe(90);
  });

  it('keep the recent maps, at most ten, without broken entries (Q-179)', () => {
    const many = Array.from({ length: 12 }, (_, i) => `/maps/${String(i)}.lumencarta`);
    expect(parseSettings({ recentMaps: [7, '', ...many] }).recentMaps).toEqual(many.slice(0, 10));
    expect(parseSettings({ recentMaps: 'x' }).recentMaps).toEqual([]);
  });

  it('keep the saved gradients and drop only the broken ones (Q-163)', () => {
    const good = BUILTIN_GRADIENTS[0];
    const { gradients } = parseSettings({ gradients: [good, { name: 'Broken', stops: [] }, 7] });
    expect(gradients).toEqual([good]);
    expect(parseSettings({ gradients: 'x' }).gradients).toEqual([]);
  });
});
