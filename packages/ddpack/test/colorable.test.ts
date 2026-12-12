import { describe, expect, it } from 'vitest';
import { Catalog, loadPack, memorySource, parsePackContents, serializePackContents } from '../src';
import { DEFAULT_COLOR_LIMITS } from '../src/pack/colorable';
import { colorPack, miniPack } from '../src/testing';

const load = (bytes: Uint8Array) => loadPack(memorySource(bytes), 'colors.dungeondraft_pack');
const own = { enabled: true, min_redness: 0.2, min_saturation: 0.1, red_tolerance: 0.3 };

describe('colourable images', () => {
  it('are found by tag, by path and by tileset type, and no others', async () => {
    const catalog = new Catalog([await load(colorPack())]);
    const limits = (path: string) => catalog.colorLimits('color001', `textures/${path}`);
    expect(limits('objects/cushion_1x1.png')).toEqual(DEFAULT_COLOR_LIMITS); // tag
    expect(limits('patterns/colorable/carpet.png')).toEqual(DEFAULT_COLOR_LIMITS); // path
    expect(limits('tilesets/simple.png')).toEqual(DEFAULT_COLOR_LIMITS); // tileset type
    expect(limits('objects/box_1x1.png')).toBeUndefined();
    expect(catalog.colorLimits('mini0001', 'textures/objects/cushion_1x1.png')).toBeUndefined();
  });

  it("use the pack's own limits when they are switched on", async () => {
    const pack = await load(colorPack(own));
    expect(pack.colorLimits).toEqual({ minRedness: 0.2, minSaturation: 0.1, redTolerance: 0.3 });
    expect(new Catalog([pack]).colorLimits('color001', 'textures/objects/cushion_1x1.png')).toEqual(
      pack.colorLimits,
    );
    // They survive the index cache.
    expect(parsePackContents(serializePackContents(pack))).toEqual(pack);
  });

  it.each([
    ['switched off', { ...own, enabled: false }],
    ['broken', { ...own, min_redness: 'much' }],
    ['out of range', { ...own, red_tolerance: 7 }],
  ])('fall back to the defaults when the limits are %s', async (_what, overrides) => {
    const pack = await load(colorPack(overrides));
    expect(pack.colorLimits).toBeUndefined();
    expect(new Catalog([pack]).colorLimits('color001', 'textures/objects/cushion_1x1.png')).toEqual(
      DEFAULT_COLOR_LIMITS,
    );
  });

  it('a pack without any has none', async () => {
    const catalog = new Catalog([await load(miniPack())]);
    expect(catalog.colorLimits('mini0001', 'textures/objects/crate_1x1.png')).toBeUndefined();
  });
});
