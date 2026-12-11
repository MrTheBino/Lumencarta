<script lang="ts">
  import { isPathElement } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const cell = $derived(ui.map?.cellSizePx ?? 256);
  /** The selected path, whose values the panel shows and changes (one undo step per change). */
  const selected = $derived(
    ui.selectedPath === null
      ? undefined
      : ui.map?.floors
          .flatMap((f) => f.layers.flatMap((l) => l.elements))
          .filter(isPathElement)
          .find((p) => p.id === ui.selectedPath),
  );
  const fadeStart = $derived(selected ? (selected.fadeStart ?? 0) / cell : ui.pathFadeStart);
  const fadeEnd = $derived(selected ? (selected.fadeEnd ?? 0) / cell : ui.pathFadeEnd);
  const softEdge = $derived(selected ? (selected.softEdge ?? 0) : ui.pathSoftEdge);

  function set(key: 'fadeStart' | 'fadeEnd' | 'softEdge', value: number): void {
    if (key === 'fadeStart') ui.pathFadeStart = value;
    if (key === 'fadeEnd') ui.pathFadeEnd = value;
    if (key === 'softEdge') ui.pathSoftEdge = value;
    if (selected)
      controller.updateSelectedPath({ [key]: key === 'softEdge' ? value : value * cell });
  }
  const num = (e: Event) => Number((e.currentTarget as HTMLInputElement).value);
</script>

<div class="panel" data-testid="path-panel">
  <h2>{selected ? 'Selected path' : 'New paths'}</h2>
  <label>
    Run out at the start {fadeStart.toFixed(1)} cells
    <input
      type="range"
      min="0"
      max="8"
      step="0.25"
      value={fadeStart}
      onchange={(e) => {
        set('fadeStart', num(e));
      }}
      data-testid="path-fade-start"
    />
  </label>
  <label>
    Run out at the end {fadeEnd.toFixed(1)} cells
    <input
      type="range"
      min="0"
      max="8"
      step="0.25"
      value={fadeEnd}
      onchange={(e) => {
        set('fadeEnd', num(e));
      }}
      data-testid="path-fade-end"
    />
  </label>
  <label>
    Soft sides {Math.round(softEdge * 100)} %
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      value={softEdge}
      onchange={(e) => {
        set('softEdge', num(e));
      }}
      data-testid="path-soft-edge"
    />
  </label>
  <p class="hint">0 keeps an end hard, e.g. where a path meets a door.</p>
  {#if selected}
    <p class="hint" data-testid="path-edit-hint">
      Drag a point to move it, double-click the line to add a point, right-click a point to remove
      it. Click an end point to extend the path; Enter finishes.
    </p>
  {/if}
</div>

<style>
  .panel {
    position: absolute;
    top: 8px;
    left: 60px;
    z-index: 4;
    display: grid;
    gap: 6px;
    width: 210px;
    padding: 8px 10px;
    background: #12151bdd;
    border: 1px solid #2c323d;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 13px;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  .hint {
    margin: 0;
    color: #6c7484;
  }
</style>
