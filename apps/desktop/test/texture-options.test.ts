import { Catalog, type PackStatus } from '@lumencarta/ddpack';
import { describe, expect, it } from 'vitest';
import {
  filterOptions,
  isWallEnd,
  groupOptions,
  rememberRecent,
  RECENT_LIMIT,
  textureKey,
  textureOptions,
  textureTitle,
} from '../src/editor/texture-options';

const pack = {
  status: 'loaded',
  fileName: 'stone.dungeondraft_pack',
  pack: {
    info: { id: 'stone01', name: 'Stone Pack' },
    walls: [{ texture: 'textures/walls/rough_stone.png' }],
    tilesets: [
      { texture: 'textures/tilesets/slate.png', name: 'Slate' },
      { texture: 'textures/tilesets/dirt_floor.png', name: '' },
    ],
  },
} as unknown as PackStatus;
const entry = { offset: 0, size: 1 };
const catalog = new Catalog([
  {
    fileName: 'stone.dungeondraft_pack',
    info: { id: 'stone01', name: 'Stone Pack', version: '1', author: '', allowThirdParty: null },
    textures: [
      { path: 'textures/patterns/normal/Marble_A.webp', kind: 'patterns', entry },
      { path: 'textures/objects/crate.png', kind: 'objects', entry },
      { path: 'textures/walls/rough_stone.png', kind: 'walls', entry },
      { path: 'textures/walls/rough_stone_end.png', kind: 'walls', entry },
      { path: 'textures/walls/Walls_Brick/Wall_Brick_Earthy_A.png', kind: 'walls', entry },
    ],
    tags: new Map(),
    sets: new Map(),
    walls: [],
    tilesets: [],
    warnings: [],
  } as unknown as ConstructorParameters<typeof Catalog>[0][number],
]);
const sources = { packStatuses: [pack], catalog };

describe('texture options', () => {
  it('offer built-ins of the kind first, then the packs, grouped by pack name', () => {
    const walls = textureOptions('wall', sources);
    // Wall definitions, and wall images without one as DungeonDraft offers them (UI-6); no end caps.
    expect(walls.map((o) => [o.group, o.title])).toEqual([
      ['Built-in', 'Stone wall'],
      ['Built-in', 'Wooden wall'],
      ['Stone Pack', 'rough stone'],
      ['Stone Pack', 'Wall Brick Earthy A'],
    ]);
    const floors = textureOptions('floor', sources);
    // Room floors: tileset definitions, and patterns as a Lumencarta extension (UI-4).
    expect(floors.filter((o) => o.group === 'Stone Pack').map((o) => o.title)).toEqual([
      'Slate',
      'dirt floor',
      'Marble A',
    ]);
    expect(groupOptions(floors).map((g) => g.group)).toEqual(['Built-in', 'Stone Pack']);
    expect(textureOptions('portal', sources).every((o) => o.group === 'Built-in')).toBe(true);
    expect(textureOptions('terrain', sources).map((o) => o.title)).toContain('Grass');
  });

  it('search all words in name, pack and path; filter by pack', () => {
    const floors = textureOptions('floor', sources);
    expect(filterOptions(floors, 'stone slate', null).map((o) => o.title)).toEqual(['Slate']);
    expect(filterOptions(floors, 'DIRT', null).map((o) => o.title)).toEqual(['dirt floor']);
    expect(filterOptions(floors, '', 'Built-in').every((o) => o.group === 'Built-in')).toBe(true);
    expect(filterOptions(floors, 'nothing like this', null)).toEqual([]);
  });

  it('keep recently used textures newest first, without doubles, at most a few', () => {
    let recent = rememberRecent([], { builtin: 'wall-stone' });
    recent = rememberRecent(recent, { builtin: 'wall-wood' });
    recent = rememberRecent(recent, { builtin: 'wall-stone' });
    expect(recent).toEqual([{ builtin: 'wall-stone' }, { builtin: 'wall-wood' }]);
    for (let i = 0; i < 20; i++)
      recent = rememberRecent(recent, { pack: 'p', path: `t/${String(i)}` });
    expect(recent).toHaveLength(RECENT_LIMIT);
  });

  it('know wall end caps', () => {
    expect(isWallEnd('textures/walls/stone_end.png')).toBe(true);
    expect(isWallEnd('textures/walls/Stone_End.WEBP')).toBe(true);
    expect(isWallEnd('textures/walls/stone.png')).toBe(false);
    expect(isWallEnd('textures/walls/endless.png')).toBe(false);
  });

  it('name any texture and key it', () => {
    expect(textureTitle({ builtin: 'floor-wood' })).toBe('Wooden planks');
    expect(textureTitle({ builtin: 'unknown' })).toBe('unknown');
    expect(textureTitle({ pack: 'p', path: 'textures/walls/Old_Brick.webp' })).toBe('Old Brick');
    expect(textureKey(null)).toBe('none');
    expect(textureKey({ pack: 'p', path: 'a' })).toBe('p:p:a');
  });
});
