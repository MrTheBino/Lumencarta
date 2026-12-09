<script lang="ts">
  import { AMBIENT_PRESETS } from '../editor/light-options';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const l = $derived(ui.map?.lighting);
  /** Every change is one undo step. */
  function set(change: Record<string, unknown>): void {
    controller.dispatchQuiet({ type: 'map.setLighting', params: change });
  }
</script>

{#if l}
  <div class="panel" data-testid="lighting-panel">
    <h2>Lighting</h2>
    <label class="check">
      <input
        type="checkbox"
        checked={l.baked}
        onchange={(e) => {
          set({ baked: e.currentTarget.checked });
        }}
        data-testid="lighting-baked"
      /> Bake light into the map image
    </label>
    <label class="check">
      Ambient light
      <input
        type="color"
        value={`#${l.ambient}`}
        onchange={(e) => {
          set({ ambient: e.currentTarget.value.slice(1).toLowerCase() });
        }}
        data-testid="lighting-ambient"
      />
    </label>
    <div class="buttons">
      {#each AMBIENT_PRESETS as p (p.id)}
        <button
          class:active={l.ambient === p.ambient}
          onclick={() => {
            set({ ambient: p.ambient });
          }}
          data-testid={`lighting-${p.id}`}
        >
          {p.title}
        </button>
      {/each}
    </div>
    <label>
      Lights in Foundry
      <select
        value={l.foundry}
        onchange={(e) => {
          set({ foundry: e.currentTarget.value });
        }}
        data-testid="lighting-foundry"
      >
        <option value="vision">Weak vision light (light is baked)</option>
        <option value="full">Full light</option>
      </select>
    </label>
    <div class="actions"><button onclick={() => (ui.lightingOpen = false)}>Close</button></div>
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
      13px system-ui,
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 14px;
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
  .buttons {
    display: flex;
    gap: 4px;
  }
  button.active {
    border-color: #6ad0ff;
  }
  select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 2px 4px;
    font: inherit;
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
