import { describe, expect, it } from 'vitest';
import { MENUS } from '../src/editor/menu';
import { SHORTCUTS } from '../src/editor/shortcuts';

describe('menu bar (UI-23)', () => {
  const items = MENUS.flatMap((m) => m.items.filter((i) => i !== null));

  it('has File, Edit, View, Map, Settings and Help, each with its own Alt letter', () => {
    expect(MENUS.map((m) => m.label)).toEqual(['File', 'Edit', 'View', 'Map', 'Settings', 'Help']);
    const keys = MENUS.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const m of MENUS) expect(m.label.toLowerCase().startsWith(m.key)).toBe(true);
  });

  it('names every entry once, and every shown shortcut is a real one', () => {
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const shortcuts = new Set(SHORTCUTS.map((s) => s.id));
    for (const item of items) {
      expect(item.label.length).toBeGreaterThan(0);
      if (item.shortcut) expect(shortcuts.has(item.shortcut), item.id).toBe(true);
    }
  });
});
