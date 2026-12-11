<script lang="ts">
  import { LIMITS } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const map = $derived(ui.map);
  let name = $state('');
  let widthCells = $state(0);
  let heightCells = $state(0);
  let cellSizePx = $state(0);

  $effect(() => {
    if (!map) return;
    name = map.name;
    widthCells = map.widthCells;
    heightCells = map.heightCells;
    cellSizePx = map.cellSizePx;
  });

  function apply(event: SubmitEvent): void {
    event.preventDefault();
    if (controller.setMapProperties({ name, widthCells, heightCells, cellSizePx })) {
      ui.propertiesOpen = false;
    }
  }
</script>

<form class="panel" data-testid="map-properties" onsubmit={apply}>
  <h2>Map properties</h2>
  <label>Name <input bind:value={name} maxlength={LIMITS.nameMaxLength} required /></label>
  <label>
    Width (cells) <input
      type="number"
      bind:value={widthCells}
      min={LIMITS.minCells}
      max={LIMITS.maxCells}
      required
    />
  </label>
  <label>
    Height (cells) <input
      type="number"
      bind:value={heightCells}
      min={LIMITS.minCells}
      max={LIMITS.maxCells}
      required
    />
  </label>
  <label>
    Pixels per cell <input
      type="number"
      bind:value={cellSizePx}
      min={LIMITS.minCellSizePx}
      max={LIMITS.maxCellSizePx}
      required
    />
  </label>
  <div class="actions">
    <button type="button" onclick={() => (ui.propertiesOpen = false)}>Cancel</button>
    <button type="submit">Apply</button>
  </div>
</form>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 5;
    display: grid;
    gap: 8px;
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
    margin: 0 0 4px;
    font-size: 14px;
  }
  label {
    display: grid;
    gap: 3px;
  }
  input {
    background: #12151b;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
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
