<script lang="ts">
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import type { LightChange } from '../editor/light-options';
  import type { PackService } from '../editor/packs';
  import LightFields from './LightFields.svelte';

  let { ui, packs }: { ui: EditorUiState; packs: PackService } = $props();

  function change(c: LightChange): void {
    ui.lightStyle = { ...ui.lightStyle, ...c };
  }
</script>

<div class="panel" data-testid="light-panel">
  <h2>Light</h2>
  <p class="hint">Click to place a light; drag to set its range. Select it (E) to change it.</p>
  <LightFields {ui} {packs} values={ui.lightStyle} onchange={change} />
  <button onclick={() => (ui.lightingOpen = true)} data-testid="open-lighting">
    Ambient light…
  </button>
</div>

<style>
  .panel {
    position: absolute;
    top: 8px;
    left: 60px;
    z-index: 4;
    display: grid;
    gap: 6px;
    width: 220px;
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
  .hint {
    margin: 0;
    color: #9aa3b2;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 8px;
    font: inherit;
    cursor: pointer;
  }
</style>
