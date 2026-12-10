import { describe, expect, it } from 'vitest';
import { keysOf, SHORTCUTS, shortcutFor, TOOL_KEYS } from '../src/editor/shortcuts';

const key = (k: string, mods: { ctrl?: boolean; shift?: boolean; meta?: boolean } = {}) => ({
  key: k,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  shiftKey: mods.shift ?? false,
});
const idle = { selecting: false, drawing: false };

describe('shortcuts', () => {
  it('have unique IDs and one per tool', () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { tool } of TOOL_KEYS) expect(ids).toContain(`tool.${tool}`);
  });

  it('never give one key press two meanings in the same situation', () => {
    const presses = SHORTCUTS.flatMap((s) => s.keys.split(' / ').map((k) => ({ id: s.id, k })));
    for (const state of [
      idle,
      { selecting: true, drawing: false },
      { selecting: false, drawing: true },
    ]) {
      const meaning = new Map<string, string>();
      for (const { k } of presses) {
        const parts = k === '+' ? ['+'] : k.split('+');
        const last = parts.at(-1) ?? '';
        const e = key(last === 'Space' ? ' ' : last, {
          ctrl: parts.includes('Ctrl'),
          shift: parts.includes('Shift'),
        });
        const found = shortcutFor(e, state)?.id ?? '';
        const before = meaning.get(k);
        if (before !== undefined) expect(found).toBe(before);
        meaning.set(k, found);
      }
    }
  });

  it('find the action of a key press', () => {
    expect(shortcutFor(key('s', { ctrl: true }), idle)?.id).toBe('file.save');
    expect(shortcutFor(key('S', { ctrl: true, shift: true }), idle)?.id).toBe('file.saveAs');
    expect(shortcutFor(key('s', { meta: true }), idle)?.id).toBe('file.save'); // ⌘ on macOS
    expect(shortcutFor(key('s'), idle)?.id).toBe('view.snap');
    expect(shortcutFor(key('z', { ctrl: true }), idle)?.id).toBe('edit.undo');
    expect(shortcutFor(key('Z', { ctrl: true, shift: true }), idle)?.id).toBe('edit.redo');
    expect(shortcutFor(key('y', { ctrl: true }), idle)?.id).toBe('edit.redo');
    expect(shortcutFor(key('r'), idle)?.id).toBe('tool.room');
    expect(shortcutFor(key('r', { ctrl: true }), idle)).toBeUndefined();
    expect(shortcutFor(key('?', { shift: true }), idle)?.id).toBe('panel.shortcuts');
    expect(shortcutFor(key('F1'), idle)?.id).toBe('panel.shortcuts');
    expect(shortcutFor(key('+', { shift: true }), idle)?.id).toBe('view.zoomIn');
    expect(shortcutFor(key('='), idle)?.id).toBe('view.zoomIn');
    expect(shortcutFor(key('-'), idle)?.id).toBe('view.zoomOut');
    expect(shortcutFor(key('0'), idle)?.id).toBe('view.fit');
    expect(shortcutFor(key(','), idle)).toBeUndefined();
    expect(shortcutFor(key(',', { ctrl: true }), idle)?.id).toBe('panel.settings');
    expect(shortcutFor(key(' '), idle)?.id).toBe('view.pan');
    expect(shortcutFor(key('PageUp'), idle)?.id).toBe('view.floorUp');
    expect(shortcutFor(key('PageDown'), idle)?.id).toBe('view.floorDown');
    expect(shortcutFor(key('h'), idle)?.id).toBe('tool.opening');
    expect(shortcutFor(key('u'), idle)?.id).toBe('tool.connection');
  });

  it('use selection and drawing keys only then', () => {
    expect(shortcutFor(key('x'), idle)).toBeUndefined();
    expect(shortcutFor(key('x'), { selecting: true, drawing: false })?.id).toBe('selection.mirror');
    expect(shortcutFor(key('Backspace'), idle)).toBeUndefined();
    expect(shortcutFor(key('Backspace'), { selecting: true, drawing: false })?.id).toBe(
      'selection.delete',
    );
    expect(shortcutFor(key('Backspace'), { selecting: false, drawing: true })?.id).toBe(
      'drawing.undoPoint',
    );
    expect(shortcutFor(key('d', { ctrl: true }), idle)).toBeUndefined();
  });

  it('show their keys, with ⌘ on macOS', () => {
    expect(keysOf('file.save')).toBe('Ctrl+S');
    expect(keysOf('file.save', true)).toBe('⌘S');
    expect(keysOf('nope')).toBe('');
  });
});
