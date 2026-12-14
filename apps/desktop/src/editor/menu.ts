/**
 * The menu bar (UI-23, Q-136): drawn by the app. Every entry runs the same action as its button
 * or shortcut; entries with a shortcut name it by the shortcut's ID (`shortcuts.ts`).
 */
import { recentLabel } from './recent';
import type { EditorUiState } from './ui-state.svelte';

/** What the menu needs from the editor. */
export interface MenuHost {
  readonly ui: EditorUiState;
  /** Runs a shortcut's action by its ID. */
  runShortcutAction(id: string): boolean;
  toggleFloorBelow(): unknown;
  toggleRoofs(): void;
  toggleGmTexts(): void;
  /** Opens a map of the list of recent ones (Q-179). */
  openRecent(path: string): unknown;
  clearRecent(): unknown;
  /** Closes the window (asks first about unsaved changes); absent in the browser build. */
  quit: (() => void) | null;
  /** Shows the version and licence. */
  about(): void;
  startOrStopRecording(): void;
}

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** The label as it is now, e.g. "Undo Place asset" (default: `label`). */
  readonly labelNow?: (ui: EditorUiState) => string;
  /** The shortcut shown next to the entry. */
  readonly shortcut?: string;
  /** A switch: shown with a check mark while on. */
  readonly checked?: (ui: EditorUiState) => boolean;
  readonly enabled?: (ui: EditorUiState, host: MenuHost) => boolean;
  /** Shown dimmed at the right, e.g. the folder of a map. */
  readonly detail?: string;
  /** Opens a list of entries beside it instead of running something. */
  readonly submenu?: (ui: EditorUiState) => readonly (MenuItem | null)[];
  run(host: MenuHost): void;
}

export interface Menu {
  readonly id: string;
  readonly label: string;
  /** Alt + this letter opens the menu. */
  readonly key: string;
  /** Entries; null is a separator. */
  readonly items: readonly (MenuItem | null)[];
}

/** An entry that runs a shortcut's action. */
const shortcut = (
  id: string,
  label: string,
  extra: Partial<Pick<MenuItem, 'checked' | 'enabled'>> = {},
): MenuItem => ({
  id,
  label,
  shortcut: id,
  ...extra,
  run: (host) => {
    host.runShortcutAction(id);
  },
});

/** An entry that opens or closes a panel of the top bar. */
const panel = (
  id: string,
  label: string,
  key: 'propertiesOpen' | 'lightingOpen' | 'shadowsOpen' | 'lookOpen' | 'tracingOpen',
): MenuItem => ({
  id,
  label,
  checked: (ui) => ui[key],
  run: (host) => {
    host.ui[key] = !host.ui[key];
  },
});

/** The maps opened or saved last, newest first, and an entry that empties the list (Q-179). */
const recentMaps = (ui: EditorUiState): readonly (MenuItem | null)[] => [
  ...ui.settings.recentMaps.map((path, i): MenuItem => {
    const { name, folder } = recentLabel(path);
    return {
      id: `file.recent.${String(i)}`,
      label: name,
      detail: folder,
      run: (host) => void host.openRecent(path),
    };
  }),
  null,
  {
    id: 'file.recent.clear',
    label: 'Clear the list',
    run: (host) => void host.clearRecent(),
  },
];

export const MENUS: readonly Menu[] = [
  {
    id: 'file',
    label: 'File',
    key: 'f',
    items: [
      shortcut('file.new', 'New map'),
      shortcut('file.open', 'Open…'),
      {
        id: 'file.recent',
        label: 'Open recent',
        enabled: (ui) => ui.settings.recentMaps.length > 0,
        submenu: recentMaps,
        run: () => undefined,
      },
      shortcut('file.save', 'Save'),
      shortcut('file.saveAs', 'Save as…'),
      null,
      shortcut('file.export', 'Export…'),
      {
        id: 'file.record',
        label: 'Record actions',
        checked: (ui) => ui.recording,
        run: (host) => {
          host.startOrStopRecording();
        },
      },
      null,
      {
        id: 'file.quit',
        label: 'Quit',
        enabled: (_ui, host) => host.quit !== null,
        run: (host) => host.quit?.(),
      },
    ],
  },
  {
    id: 'edit',
    label: 'Edit',
    key: 'e',
    items: [
      {
        ...shortcut('edit.undo', 'Undo', { enabled: (ui) => ui.history.canUndo }),
        labelNow: (ui) => (ui.history.undoLabel ? `Undo ${ui.history.undoLabel}` : 'Undo'),
      },
      {
        ...shortcut('edit.redo', 'Redo', { enabled: (ui) => ui.history.canRedo }),
        labelNow: (ui) => (ui.history.redoLabel ? `Redo ${ui.history.redoLabel}` : 'Redo'),
      },
      null,
      shortcut('selection.duplicate', 'Duplicate', { enabled: (ui) => ui.selection.length > 0 }),
      shortcut('selection.similar', 'Select similar', {
        enabled: (ui) => ui.selection.length > 0,
      }),
      shortcut('selection.delete', 'Delete', { enabled: (ui) => ui.selection.length > 0 }),
      shortcut('selection.mirror', 'Mirror', { enabled: (ui) => ui.selection.length > 0 }),
    ],
  },
  {
    id: 'view',
    label: 'View',
    key: 'v',
    items: [
      shortcut('view.grid', 'Grid', { checked: (ui) => ui.gridVisible }),
      shortcut('view.snap', 'Snap to the grid', { checked: (ui) => ui.snap }),
      {
        id: 'view.floorBelow',
        label: 'Floor below',
        checked: (ui) => ui.settings.floorBelow,
        run: (host) => void host.toggleFloorBelow(),
      },
      {
        id: 'view.roofs',
        label: 'Roofs',
        checked: (ui) => ui.showRoofs,
        run: (host) => {
          host.toggleRoofs();
        },
      },
      {
        id: 'view.gmTexts',
        label: 'Game master’s texts',
        checked: (ui) => ui.showGmTexts,
        run: (host) => {
          host.toggleGmTexts();
        },
      },
      shortcut('view.outlines', 'Outlines', { checked: (ui) => ui.showOutlines }),
      null,
      shortcut('panel.layers', 'Layer bar', { checked: (ui) => ui.layersOpen }),
      shortcut('panel.assets', 'Asset browser', { checked: (ui) => ui.browserOpen }),
      null,
      shortcut('view.fit', 'Fit the map'),
      shortcut('view.zoomIn', 'Zoom in'),
      shortcut('view.zoomOut', 'Zoom out'),
    ],
  },
  {
    id: 'map',
    label: 'Map',
    key: 'm',
    items: [
      panel('map.properties', 'Map properties…', 'propertiesOpen'),
      panel('map.lighting', 'Lighting…', 'lightingOpen'),
      panel('map.shadows', 'Shadows…', 'shadowsOpen'),
      panel('map.look', 'Look…', 'lookOpen'),
      null,
      panel('map.tracing', 'Tracing image…', 'tracingOpen'),
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    key: 's',
    items: [
      shortcut('panel.settings', 'Settings…'),
      shortcut('panel.packs', 'Packs…'),
      shortcut('panel.plugins', 'Plugins…'),
    ],
  },
  {
    id: 'help',
    label: 'Help',
    key: 'h',
    items: [
      shortcut('panel.shortcuts', 'Keyboard shortcuts'),
      {
        id: 'help.about',
        label: 'About Lumencarta',
        run: (host) => {
          host.about();
        },
      },
    ],
  },
];
