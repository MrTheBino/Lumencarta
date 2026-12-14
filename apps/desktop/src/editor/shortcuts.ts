/**
 * Every keyboard shortcut of the editor in one table (P11-01, Q-075: fixed, documented). The key
 * handler, the tool tips and the shortcuts overview all read it, so they cannot disagree.
 */
import type { ToolKind } from './tools';

export type ShortcutArea = 'File' | 'Edit' | 'Selection' | 'Drawing' | 'Tools' | 'View' | 'Panels';

export interface Shortcut {
  /** The action, e.g. `file.save` or `tool.room`. */
  readonly id: string;
  /** Keys as written in the overview, e.g. `Ctrl+Shift+S`, `R`, `Delete`; several with ` / `. */
  readonly keys: string;
  readonly title: string;
  readonly area: ShortcutArea;
  /** Only while elements are selected, or while a shape is being drawn. */
  readonly when?: 'selection' | 'drawing';
}

/** Tools by their key (also the order of the tool bar). */
export const TOOL_KEYS: readonly { tool: ToolKind; key: string }[] = [
  { tool: 'navigate', key: 'V' },
  { tool: 'select', key: 'E' },
  { tool: 'pick', key: 'J' },
  { tool: 'room', key: 'R' },
  { tool: 'subtract', key: 'C' },
  { tool: 'wall', key: 'W' },
  { tool: 'door', key: 'D' },
  { tool: 'window', key: 'O' },
  { tool: 'move', key: 'M' },
  { tool: 'path', key: 'P' },
  { tool: 'floor', key: 'L' },
  { tool: 'water', key: 'A' },
  { tool: 'scatter', key: 'B' },
  { tool: 'light', key: 'I' },
  { tool: 'terrain', key: 'T' },
  { tool: 'opening', key: 'H' },
  { tool: 'connection', key: 'U' },
  { tool: 'mood', key: 'K' },
  { tool: 'roof', key: 'Q' },
  { tool: 'text', key: 'Z' },
];

const TOOL_TITLES: Record<ToolKind, string> = {
  navigate: 'Navigate',
  select: 'Select',
  pick: 'Picker',
  room: 'Room',
  subtract: 'Cut',
  wall: 'Wall',
  door: 'Door',
  window: 'Window',
  move: 'Move',
  path: 'Path',
  floor: 'Floor',
  water: 'Water',
  scatter: 'Scatter',
  light: 'Light',
  terrain: 'Terrain',
  opening: 'Opening',
  connection: 'Stairs',
  mood: 'Mood brush',
  roof: 'Roof',
  text: 'Text',
};

export const SHORTCUTS: readonly Shortcut[] = [
  { id: 'file.new', keys: 'Ctrl+N', title: 'New map', area: 'File' },
  { id: 'file.open', keys: 'Ctrl+O', title: 'Open…', area: 'File' },
  { id: 'file.save', keys: 'Ctrl+S', title: 'Save', area: 'File' },
  { id: 'file.saveAs', keys: 'Ctrl+Shift+S', title: 'Save as…', area: 'File' },
  { id: 'file.export', keys: 'Ctrl+E', title: 'Export…', area: 'File' },
  { id: 'edit.undo', keys: 'Ctrl+Z', title: 'Undo', area: 'Edit' },
  { id: 'edit.redo', keys: 'Ctrl+Shift+Z / Ctrl+Y', title: 'Redo', area: 'Edit' },
  {
    id: 'selection.duplicate',
    keys: 'Ctrl+D',
    title: 'Duplicate the selected objects',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'selection.similar',
    keys: 'Y',
    title: 'Select everything on the floor that looks the same',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'selection.delete',
    keys: 'Delete / Backspace',
    title: 'Delete the selection',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'selection.mirror',
    keys: 'X',
    title: 'Mirror the selected objects',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'selection.forward',
    keys: ']',
    title: 'Bring the selected objects forward',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'selection.backward',
    keys: '[',
    title: 'Send the selected objects backward',
    area: 'Selection',
    when: 'selection',
  },
  {
    id: 'drawing.finish',
    keys: 'Enter',
    title: 'Finish the shape, wall or path',
    area: 'Drawing',
  },
  {
    id: 'drawing.undoPoint',
    keys: 'Backspace',
    title: 'Remove the last point',
    area: 'Drawing',
    when: 'drawing',
  },
  {
    id: 'drawing.cancel',
    keys: 'Escape',
    title: 'Cancel drawing, clear the selection, or back to Navigate',
    area: 'Drawing',
  },
  ...TOOL_KEYS.map(({ tool, key }) => ({
    id: `tool.${tool}`,
    keys: key,
    title: `${TOOL_TITLES[tool]} tool`,
    area: 'Tools' as const,
  })),
  { id: 'view.floorUp', keys: 'PageUp', title: 'Go to the floor above', area: 'View' },
  { id: 'view.floorDown', keys: 'PageDown', title: 'Go to the floor below', area: 'View' },
  { id: 'view.grid', keys: 'G', title: 'Show or hide the grid', area: 'View' },
  { id: 'view.outlines', keys: 'N', title: 'Outlines of walls, doors and lights', area: 'View' },
  { id: 'view.snap', keys: 'S', title: 'Snap to the grid on or off', area: 'View' },
  { id: 'view.fit', keys: 'F / 0', title: 'Fit the map into the window', area: 'View' },
  { id: 'view.zoomIn', keys: '+', title: 'Zoom in', area: 'View' },
  { id: 'view.zoomOut', keys: '-', title: 'Zoom out', area: 'View' },
  { id: 'view.pan', keys: 'Space', title: 'Hold to pan with the mouse', area: 'View' },
  { id: 'panel.shortcuts', keys: '? / F1', title: 'This overview of shortcuts', area: 'Panels' },
  { id: 'panel.settings', keys: 'Ctrl+,', title: 'Settings', area: 'Panels' },
  { id: 'panel.layers', keys: 'Ctrl+L', title: 'Show or hide the layer bar', area: 'Panels' },
  { id: 'panel.assets', keys: 'Ctrl+B', title: 'Show or hide the asset browser', area: 'Panels' },
  { id: 'panel.plugins', keys: 'Ctrl+P', title: 'Plugins', area: 'Panels' },
  { id: 'panel.packs', keys: 'Ctrl+Shift+P', title: 'Packs', area: 'Panels' },
];

/** A key combination of the table, parsed. */
interface Combo {
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly key: string;
}

/** Keys whose event `key` differs from how they are written. */
const KEY_NAMES: Record<string, string> = { space: ' ', '+': '+', '-': '-' };

function combos(keys: string): Combo[] {
  return keys.split(' / ').map((k) => {
    const parts = k.split('+').filter((p, i, all) => p !== '' || i === all.length - 1);
    // "Ctrl++" is not used; a lone "+" is the key itself.
    const key = k === '+' ? '+' : (parts.at(-1) ?? '');
    return {
      ctrl: parts.includes('Ctrl'),
      shift: parts.includes('Shift'),
      key: KEY_NAMES[key.toLowerCase()] ?? key.toLowerCase(),
    };
  });
}

const parsed = new Map(SHORTCUTS.map((s) => [s.id, combos(s.keys)]));

export interface KeyInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

/** Keys typed with Shift on most layouts: their Shift is part of the character. */
const SHIFTED = new Set(['?', '+', '{', '}', '<', '>']);

function matches(combo: Combo, e: KeyInput): boolean {
  const key = e.key.toLowerCase();
  const typed = key === combo.key || (combo.key === '+' && key === '=');
  if (!typed) return false;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl !== combo.ctrl) return false;
  // Shift only matters for letters and named keys, not for characters that need it.
  return SHIFTED.has(key) || combo.key === '+' || e.shiftKey === combo.shift;
}

/**
 * The shortcut a key press means here: entries that need a selection or a shape being drawn only
 * count then, and they come first (Backspace undoes a point while drawing, deletes otherwise).
 */
export function shortcutFor(
  e: KeyInput,
  state: { readonly selecting: boolean; readonly drawing: boolean },
): Shortcut | undefined {
  const usable = SHORTCUTS.filter(
    (s) => (s.when !== 'selection' || state.selecting) && (s.when !== 'drawing' || state.drawing),
  );
  const ordered = [...usable.filter((s) => s.when), ...usable.filter((s) => !s.when)];
  return ordered.find((s) => (parsed.get(s.id) ?? []).some((c) => matches(c, e)));
}

/** The keys of an action for a tool tip, e.g. "Ctrl+S" (⌘ on macOS). */
export function keysOf(id: string, mac = false): string {
  const keys = SHORTCUTS.find((s) => s.id === id)?.keys ?? '';
  return mac ? keys.replaceAll('Ctrl+', '⌘') : keys;
}
