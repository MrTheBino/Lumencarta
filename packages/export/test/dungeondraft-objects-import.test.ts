import { isAssetElement } from '@lumencarta/core';
import { describe, expect, it } from 'vitest';
import { importDungeondraftMap } from '../src/import/dungeondraft-map';

const obj = (over: Record<string, unknown> = {}) => ({
  position: 'Vector2( 640, 384 )',
  rotation: -1.047198,
  scale: 'Vector2( 1.5, 1.5 )',
  mirror: false,
  texture: 'res://packs/mini0001/textures/objects/crate_1x1.png',
  layer: 100,
  shadow: true,
  ...over,
});

function importObjects(objects: unknown[]) {
  const text = JSON.stringify({
    world: {
      format: 3,
      width: 8,
      height: 8,
      levels: {
        '0': {
          label: 'L',
          walls: [
            {
              points: 'PoolVector2Array( 0, 0, 512, 0 )',
              loop: false,
              texture: 'res://packs/mini0001/textures/walls/stone.png',
              portals: [],
            },
          ],
          portals: [],
          layers: { '100': 'User Layer 1', '200': 'User Layer 2', '700': 'Above Walls' },
          objects,
        },
      },
    },
  });
  return importDungeondraftMap(text);
}

describe('import objects from .dungeondraft_map', () => {
  it('takes position, rotation (radians → degrees), scale and tint onto named layers around the walls', () => {
    const { map, warnings } = importObjects([
      obj(),
      obj({ layer: 200, custom_color: 'ff6b3834', rotation: 0 }),
      obj({ layer: 700, rotation: 3.141593 }),
    ]);
    const layers = map.floors[0]?.layers ?? [];
    expect(layers.map((l) => l.name)).toEqual([
      'User Layer 1',
      'User Layer 2',
      'Walls',
      'Above Walls',
    ]);
    expect(layers[0]?.elements[0]).toMatchObject({
      kind: 'asset',
      pack: 'mini0001',
      path: 'textures/objects/crate_1x1.png',
      x: 640,
      y: 384,
      rotation: -60,
      scale: 1.5,
      mirror: false,
      tint: null,
      shadow: 'default',
    });
    expect(layers[1]?.elements[0]).toMatchObject({ tint: '6b3834' });
    expect(layers[3]?.elements[0]).toMatchObject({ rotation: 180 });
    expect(map.shadows.objects.enabled).toBe(false);
    expect(map.shadows.walls.enabled).toBe(false);
    expect(warnings).toEqual([
      'L: 1 tinted object(s): tint is measured for mask images only; coloured images may differ.',
    ]);
  });

  it('skips DungeonDraft built-ins and unreadable objects; warns about mirror and stretching', () => {
    const { map, warnings } = importObjects([
      obj({ texture: 'res://textures/objects/clutter/boulders/boulder_07.png' }),
      obj({ position: 'nope' }),
      obj({ mirror: true, scale: 'Vector2( 1, 2 )', layer: 300 }),
    ]);
    const assets = (map.floors[0]?.layers ?? []).flatMap((l) => l.elements).filter(isAssetElement);
    expect(assets).toHaveLength(1);
    expect(assets[0]).toMatchObject({ mirror: true, scale: 1 });
    expect(map.floors[0]?.layers.map((l) => l.name)).toEqual(['Layer 300', 'Walls']);
    expect(warnings).toEqual([
      "L: 1 object(s) use DungeonDraft's own images, which Lumencarta does not have; skipped.",
      'L: 1 object(s) not readable; skipped.',
      'L: 1 object(s) are stretched unevenly; drawn with their width scale.',
      "L: 1 mirrored object(s): DungeonDraft's mirror axis is not measured yet; mirrored horizontally.",
    ]);
  });
});
