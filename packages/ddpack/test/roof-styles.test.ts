import { describe, expect, it } from 'vitest';
import { roofStyles } from '../src/pack/roof-styles';
import type { TextureEntry } from '../src/pack/types';

const entry = (path: string, kind: TextureEntry['kind'] = 'roofs'): TextureEntry => ({
  path,
  kind,
  entry: { path, offset: 0, size: 1 },
});

describe('roofStyles (phase 15)', () => {
  it('groups textures/roofs/<style>/ and names its four parts, missing ones and others', () => {
    const styles = roofStyles([
      entry('textures/roofs/thatched/tiles.png'),
      entry('textures/roofs/thatched/edge.png'),
      entry('textures/roofs/thatched/Ridge.WEBP'),
      entry('textures/roofs/thatched/hip.png'),
      entry('textures/roofs/slate/tiles.webp'),
      entry('textures/roofs/slate/preview.png'),
      entry('textures/roofs/loose.png'), // directly in roofs/: no style
      entry('textures/objects/roof_tile.png', 'objects'),
    ]);
    expect(styles).toEqual([
      {
        folder: 'textures/roofs/slate',
        name: 'slate',
        parts: { tiles: 'textures/roofs/slate/tiles.webp' },
        missing: ['edge', 'ridge', 'hip'],
        other: ['textures/roofs/slate/preview.png'],
      },
      {
        folder: 'textures/roofs/thatched',
        name: 'thatched',
        parts: {
          tiles: 'textures/roofs/thatched/tiles.png',
          edge: 'textures/roofs/thatched/edge.png',
          ridge: 'textures/roofs/thatched/Ridge.WEBP',
          hip: 'textures/roofs/thatched/hip.png',
        },
        missing: [],
        other: [],
      },
    ]);
  });

  it('a second image of the same part counts as other; no roofs give no styles', () => {
    const styles = roofStyles([
      entry('textures/roofs/a/tiles.png'),
      entry('textures/roofs/a/tiles.webp'),
    ]);
    expect(styles[0]?.parts).toEqual({ tiles: 'textures/roofs/a/tiles.png' });
    expect(styles[0]?.other).toEqual(['textures/roofs/a/tiles.webp']);
    expect(roofStyles([entry('textures/walls/stone.png', 'walls')])).toEqual([]);
  });
});
