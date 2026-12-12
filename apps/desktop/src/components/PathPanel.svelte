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
  type Length = 'fadeStart' | 'fadeEnd' | 'taperStart' | 'taperEnd';
  type Share = 'softEdge' | 'smoothness' | 'offset';
  /** The values shown: the selected path's, or those of new paths. */
  const look = $derived(
    selected
      ? {
          fadeStart: (selected.fadeStart ?? 0) / cell,
          fadeEnd: (selected.fadeEnd ?? 0) / cell,
          taperStart: (selected.taperStart ?? 0) / cell,
          taperEnd: (selected.taperEnd ?? 0) / cell,
          softEdge: selected.softEdge ?? 0,
          smoothness: selected.smoothness ?? 1,
          offset: selected.offset ?? 0,
          flip: selected.flip === true,
        }
      : {
          fadeStart: ui.pathFadeStart,
          fadeEnd: ui.pathFadeEnd,
          taperStart: ui.pathTaperStart,
          taperEnd: ui.pathTaperEnd,
          softEdge: ui.pathSoftEdge,
          smoothness: ui.pathSmoothness,
          offset: ui.pathOffset,
          flip: ui.pathFlip,
        },
  );
  const { fadeStart, fadeEnd, softEdge } = $derived(look);

  /** Sets a value for new paths, and changes the selected path (one undo step). */
  function set(key: Length | Share, value: number): void {
    if (key === 'fadeStart') ui.pathFadeStart = value;
    if (key === 'fadeEnd') ui.pathFadeEnd = value;
    if (key === 'softEdge') ui.pathSoftEdge = value;
    if (key === 'taperStart') ui.pathTaperStart = value;
    if (key === 'taperEnd') ui.pathTaperEnd = value;
    if (key === 'smoothness') ui.pathSmoothness = value;
    if (key === 'offset') ui.pathOffset = value;
    const share = key === 'softEdge' || key === 'smoothness' || key === 'offset';
    if (selected) controller.updateSelectedPath({ [key]: share ? value : value * cell });
  }
  function setFlip(flip: boolean): void {
    ui.pathFlip = flip;
    if (selected) controller.updateSelectedPath({ flip });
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
  <details data-testid="path-more">
    <summary>Points, curve, texture</summary>
    <label>
      Pointed start {look.taperStart.toFixed(1)} cells
      <input
        type="range"
        min="0"
        max="8"
        step="0.25"
        value={look.taperStart}
        onchange={(e) => {
          set('taperStart', num(e));
        }}
        data-testid="path-taper-start"
      />
    </label>
    <label>
      Pointed end {look.taperEnd.toFixed(1)} cells
      <input
        type="range"
        min="0"
        max="8"
        step="0.25"
        value={look.taperEnd}
        onchange={(e) => {
          set('taperEnd', num(e));
        }}
        data-testid="path-taper-end"
      />
    </label>
    <label title="How round the corners run; 0 gives straight pieces">
      Roundness {Math.round(look.smoothness * 100)} %
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={look.smoothness}
        onchange={(e) => {
          set('smoothness', num(e));
        }}
        data-testid="path-smoothness"
      />
    </label>
    <label title="Where in the texture the path starts, so that paths side by side differ">
      Texture starts at {Math.round(look.offset * 100)} %
      <input
        type="range"
        min="0"
        max="0.95"
        step="0.05"
        value={look.offset}
        onchange={(e) => {
          set('offset', num(e));
        }}
        data-testid="path-offset"
      />
    </label>
    <label
      class="check"
      title="Mirrors the texture across the path: a cliff then faces the other way"
    >
      <input
        type="checkbox"
        checked={look.flip}
        onchange={(e) => {
          setFlip(e.currentTarget.checked);
        }}
        data-testid="path-flip"
      />
      Mirror the texture
    </label>
    <div class="buttons">
      <button
        title="Start at a random place in the texture"
        onclick={() => {
          set('offset', Math.round(Math.random() * 99) / 100);
        }}
        data-testid="path-offset-random"
      >
        Random start
      </button>
    </div>
  </details>
  {#if selected}
    <div class="buttons">
      <button
        title="Turns the direction of the path round, with its fades and points"
        onclick={() => {
          controller.updateSelectedPath({ reverse: true });
        }}
        data-testid="path-reverse"
      >
        Reverse
      </button>
    </div>
  {/if}
  <p class="hint">0 keeps an end hard, e.g. where a path meets a door.</p>
  {#if selected}
    <p class="hint" data-testid="path-edit-hint">
      Drag a point to move it, double-click the line to add a point, right-click a point to remove
      it. Click an end point to extend the path; Enter finishes.
    </p>
  {/if}
</div>

<style>
  summary {
    cursor: pointer;
    color: #9aa3b2;
  }
  details > label {
    margin-top: 6px;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .buttons {
    display: flex;
    gap: 6px;
  }
  button {
    padding: 3px 8px;
    background: #1b2028;
    border: 1px solid #2c323d;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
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
