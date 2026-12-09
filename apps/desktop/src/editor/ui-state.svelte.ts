import type { HistorySummary, MapState } from '@lumencarta/core';

const EMPTY_HISTORY: HistorySummary = {
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  undoSteps: [],
  redoSteps: [],
  isDirty: false,
};

/** Reactive state the Svelte UI renders. Written only by the EditorController. */
export class EditorUiState {
  map = $state<MapState | null>(null);
  path = $state<string | null>(null);
  history = $state<HistorySummary>(EMPTY_HISTORY);
  gridVisible = $state(true);
  snap = $state(false);
  zoom = $state(1);
  /** Cursor position in cells (snapped when snapping is on), or empty. */
  cursor = $state('');
  /** Error or info shown to the user; never fail silently (CLAUDE.md). */
  message = $state<{ kind: 'error' | 'info'; text: string } | null>(null);
  /** Whether the "Map properties" panel is open. */
  propertiesOpen = $state(false);

  get title(): string {
    const name = this.map?.name ?? 'Lumencarta';
    return `${this.history.isDirty ? '• ' : ''}${name} – Lumencarta`;
  }
}
