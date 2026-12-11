<script lang="ts">
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const o = $derived(ui.map?.shadows.objects);
  const w = $derived(ui.map?.shadows.walls);
  /** Every change is one undo step (sent when a slider is released). */
  function set(part: 'objects' | 'walls', change: Record<string, unknown>): void {
    controller.dispatchQuiet({ type: 'map.setShadowStyle', params: { [part]: change } });
  }
</script>

{#if o && w}
  <div class="panel" data-testid="shadow-panel">
    <h2>Shadows</h2>
    <h3>Objects</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={o.enabled}
        onchange={(e) => {
          set('objects', { enabled: e.currentTarget.checked });
        }}
        data-testid="shadow-objects"
      /> On
    </label>
    <label>
      Direction {o.direction}°
      <input
        type="range"
        min="0"
        max="355"
        step="5"
        value={o.direction}
        onchange={(e) => {
          set('objects', { direction: Number(e.currentTarget.value) });
        }}
      />
    </label>
    <label>
      Distance {o.distance.toFixed(2)} cells
      <input
        type="range"
        min="0"
        max="1"
        step="0.01"
        value={o.distance}
        onchange={(e) => {
          set('objects', { distance: Number(e.currentTarget.value) });
        }}
      />
    </label>
    <label>
      Softness {o.softness.toFixed(2)} cells
      <input
        type="range"
        min="0"
        max="0.5"
        step="0.01"
        value={o.softness}
        onchange={(e) => {
          set('objects', { softness: Number(e.currentTarget.value) });
        }}
      />
    </label>
    <label>
      Strength {Math.round(o.strength * 100)} %
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={o.strength}
        onchange={(e) => {
          set('objects', { strength: Number(e.currentTarget.value) });
        }}
        data-testid="shadow-strength"
      />
    </label>
    <label class="check">
      Colour
      <input
        type="color"
        value={`#${o.color}`}
        onchange={(e) => {
          set('objects', { color: e.currentTarget.value.slice(1).toLowerCase() });
        }}
      />
    </label>
    <h3>Walls</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={w.enabled}
        onchange={(e) => {
          set('walls', { enabled: e.currentTarget.checked });
        }}
      /> On
    </label>
    <label>
      Width {w.width.toFixed(2)} cells
      <input
        type="range"
        min="0.05"
        max="1.5"
        step="0.05"
        value={w.width}
        onchange={(e) => {
          set('walls', { width: Number(e.currentTarget.value) });
        }}
      />
    </label>
    <label>
      Strength {Math.round(w.strength * 100)} %
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={w.strength}
        onchange={(e) => {
          set('walls', { strength: Number(e.currentTarget.value) });
        }}
      />
    </label>
    <label class="check">
      Colour
      <input
        type="color"
        value={`#${w.color}`}
        onchange={(e) => {
          set('walls', { color: e.currentTarget.value.slice(1).toLowerCase() });
        }}
      />
    </label>
    <div class="actions"><button onclick={() => (ui.shadowsOpen = false)}>Close</button></div>
  </div>
{/if}

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 5;
    display: grid;
    gap: 6px;
    width: 240px;
    padding: 12px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  h3 {
    margin: 4px 0 0;
    font-size: 12px;
    color: #9aa3b2;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 9px;
    font: inherit;
    cursor: pointer;
  }
</style>
