import { describe, expect, it } from 'vitest';
import { addRecent, RECENT_MAX, recentLabel } from '../src/editor/recent';

describe('recent maps (Q-179)', () => {
  it('the newest is on top, each map once, at most ten', () => {
    expect(addRecent(['b', 'a'], 'a')).toEqual(['a', 'b']);
    const full = Array.from({ length: RECENT_MAX }, (_, i) => String(i));
    expect(addRecent(full, 'new')).toEqual(['new', ...full.slice(0, -1)]);
    expect(addRecent(full, '9')).toHaveLength(RECENT_MAX);
  });

  it('are named by their file, with the folder beside', () => {
    expect(recentLabel('/home/me/maps/Old inn.lumencarta')).toEqual({
      name: 'Old inn',
      folder: '/home/me/maps',
    });
    expect(recentLabel('C:\\maps\\v1.2\\inn.LUMENCARTA')).toEqual({
      name: 'inn',
      folder: 'C:\\maps\\v1.2',
    });
    expect(recentLabel('/inn.lumencarta')).toEqual({ name: 'inn', folder: '/' });
    expect(recentLabel('inn.lumencarta')).toEqual({ name: 'inn', folder: '' });
  });
});
