<script lang="ts">
  import { SUN_PRESET_NAMES, SUN_PRESETS } from '@lumencarta/core';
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
  /** Moon or sun light (ADR-0023); also one undo step per change. */
  function setSun(change: Record<string, unknown>): void {
    controller.dispatchQuiet({ type: 'map.setSun', params: change });
  }
  const sun = $derived(l?.sun);
  const on = $derived(sun?.enabled === true);
  const TITLES: Record<string, string> = { moon: 'Moon', sun: 'Sun' };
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
    <h3>Moon or sun</h3>
    <label class="check">
      <input
        type="checkbox"
        checked={on}
        onchange={(e) => {
          setSun({ enabled: e.currentTarget.checked });
        }}
        data-testid="sun-enabled"
      /> Light from one direction, long shadows
    </label>
    <div class="buttons">
      {#each SUN_PRESET_NAMES as name (name)}
        <button
          class:active={on &&
            sun?.color === SUN_PRESETS[name].sun.color &&
            l.ambient === SUN_PRESETS[name].ambient}
          onclick={() => {
            setSun({ preset: name });
          }}
          data-testid={`sun-${name}`}
        >
          {TITLES[name]}
        </button>
      {/each}
    </div>
    {#if sun && on}
      <label>
        Shadows fall towards {Math.round(sun.direction)}°
        <input
          type="range"
          min="0"
          max="355"
          step="5"
          value={((sun.direction % 360) + 360) % 360}
          onchange={(e) => {
            setSun({ direction: Number(e.currentTarget.value) });
          }}
          data-testid="sun-direction"
        />
      </label>
      <label>
        Height above the horizon {Math.round(sun.elevation)}° (low: long shadows)
        <input
          type="range"
          min="5"
          max="85"
          step="1"
          value={sun.elevation}
          onchange={(e) => {
            setSun({ elevation: Number(e.currentTarget.value) });
          }}
          data-testid="sun-elevation"
        />
      </label>
      <label>
        Strength {Math.round(sun.intensity * 100)} %
        <input
          type="range"
          min="0"
          max="2"
          step="0.05"
          value={sun.intensity}
          onchange={(e) => {
            setSun({ intensity: Number(e.currentTarget.value) });
          }}
          data-testid="sun-intensity"
        />
      </label>
      <label>
        Soft edges {sun.softness.toFixed(2)} cells
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={sun.softness}
          onchange={(e) => {
            setSun({ softness: Number(e.currentTarget.value) });
          }}
          data-testid="sun-softness"
        />
      </label>
      <label class="check">
        Colour
        <input
          type="color"
          value={`#${sun.color}`}
          onchange={(e) => {
            setSun({ color: e.currentTarget.value.slice(1).toLowerCase() });
          }}
          data-testid="sun-color"
        />
      </label>
    {/if}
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
      13px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  h3 {
    margin: 6px 0 0;
    font-size: 13px;
    font-weight: 600;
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
