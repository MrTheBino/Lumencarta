import { describe, expect, it } from 'vitest';
import { floorPaths } from '../src/editor/exporting';

const floors = (...names: string[]) => names.map((name) => ({ name }));

describe('file names of floors exported one by one', () => {
  it('number the floors from the lowest and keep their names', () => {
    expect(floorPaths('/maps/Turm.lcscene', floors('Keller', '1. Stock'))).toEqual([
      '/maps/Turm – 1 Keller.lcscene',
      '/maps/Turm – 2 1. Stock.lcscene',
    ]);
    // Ten and more still sort like the building.
    const many = floorPaths('a.png', floors(...Array.from({ length: 11 }, () => 'x')));
    expect([many[0], many[10]]).toEqual(['a – 01 x.png', 'a – 11 x.png']);
    expect([...many].sort()).toEqual(many);
  });

  it('are never the same and hold nothing a system refuses', () => {
    const paths = floorPaths('C:\\maps\\v1.2\\Haus.webp', [
      ...floors('a/b\\c:d*?"<>|', 'same', 'same', '', ' .. ', 'x'.repeat(300), 'tab\there.'),
    ]);
    expect(new Set(paths).size).toBe(7);
    expect(paths.slice(0, 5)).toEqual([
      'C:\\maps\\v1.2\\Haus – 1 a b c d.webp',
      'C:\\maps\\v1.2\\Haus – 2 same.webp',
      'C:\\maps\\v1.2\\Haus – 3 same.webp',
      'C:\\maps\\v1.2\\Haus – 4.webp',
      'C:\\maps\\v1.2\\Haus – 5.webp',
    ]);
    expect(paths[5]?.length).toBeLessThan(100);
    expect(paths[6]).toMatch(/7 tab here\.webp$/);
  });
});
