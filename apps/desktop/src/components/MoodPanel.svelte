<script lang="ts">
  import { DEFAULT_PAINT_COLOR } from '@lumencarta/core';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    ui: EditorUiState;
  }
  let { ui }: Props = $props();

  const modes = [
    { id: 'darken', label: 'Darken', title: 'Gloom, soot, grime: darkens with the colour' },
    { id: 'tint', label: 'Tint', title: 'Blood, moss: lays the colour over' },
    { id: 'lighten', label: 'Lighten', title: 'A lit patch, mist: brightens with the colour' },
  ] as const;
  const color = $derived(ui.moodColor ?? DEFAULT_PAINT_COLOR[ui.moodMode]);
</script>

<div class="panel" data-testid="mood-panel">
  <h2>Mood brush</h2>
  <div class="modes" role="radiogroup" aria-label="Mood mode">
    {#each modes as m (m.id)}
      <button
        class:active={ui.moodMode === m.id}
        title={m.title}
        data-testid="mood-{m.id}"
        onclick={() => {
          ui.moodMode = m.id;
          ui.moodColor = null; // each mode starts from its own colour
        }}
      >
        {m.label}
      </button>
    {/each}
  </div>
  <label class="row">
    Colour
    <input
      type="color"
      value={`#${color}`}
      onchange={(e) => (ui.moodColor = e.currentTarget.value.slice(1).toLowerCase())}
      data-testid="mood-color"
    />
  </label>
  <label class="row" title="Remove mood paint of every kind on this layer">
    <input type="checkbox" bind:checked={ui.moodErase} data-testid="mood-erase" /> Erase
  </label>
  <label>
    Size {ui.moodSize.toFixed(1)} cells
    <input type="range" min="0.25" max="12" step="0.25" bind:value={ui.moodSize} />
  </label>
  <label>
    Softness {Math.round(ui.moodSoftness * 100)} %
    <input type="range" min="0" max="1" step="0.05" bind:value={ui.moodSoftness} />
  </label>
  <label>
    Strength {Math.round(ui.moodStrength * 100)} %
    <input type="range" min="0.05" max="1" step="0.05" bind:value={ui.moodStrength} />
  </label>
  <label>
    Fray {Math.round(ui.moodFray * 100)} %
    <input type="range" min="0" max="1" step="0.05" bind:value={ui.moodFray} />
  </label>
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
  .modes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3px;
  }
  .modes button {
    height: 24px;
    padding: 0;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    cursor: pointer;
    font: inherit;
  }
  .modes button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  label.row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
</style>
