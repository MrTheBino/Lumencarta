<script lang="ts">
  import { LOOK_PRESET_NAMES, NEUTRAL_LOOK } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const look = $derived(ui.map?.look ?? { ...NEUTRAL_LOOK, preset: 'none' });
  const titles: Record<string, string> = {
    none: 'None',
    gloom: 'Gloom',
    night: 'Night',
    warm: 'Warm',
    day: 'Day',
  };
  /** Every change is one undo step. */
  function set(change: Record<string, unknown>): void {
    controller.dispatchQuiet({ type: 'map.setLook', params: change });
  }
  const num = (e: Event) => Number((e.currentTarget as HTMLInputElement).value);
  const hex = (e: Event) => (e.currentTarget as HTMLInputElement).value.slice(1).toLowerCase();
</script>

<div class="panel" data-testid="look-panel">
  <h2>Look</h2>
  <div class="buttons">
    {#each LOOK_PRESET_NAMES as name (name)}
      <button
        class:active={look.preset === name}
        onclick={() => {
          set({ preset: name });
        }}
        data-testid="look-{name}"
      >
        {titles[name] ?? name}
      </button>
    {/each}
  </div>
  <label>
    Exposure {look.exposure.toFixed(2)}
    <input
      type="range"
      min="-2"
      max="2"
      step="0.05"
      value={look.exposure}
      onchange={(e) => {
        set({ exposure: num(e) });
      }}
      data-testid="look-exposure"
    />
  </label>
  <label>
    Contrast {look.contrast.toFixed(2)}
    <input
      type="range"
      min="0"
      max="2"
      step="0.05"
      value={look.contrast}
      onchange={(e) => {
        set({ contrast: num(e) });
      }}
    />
  </label>
  <label>
    Saturation {look.saturation.toFixed(2)}
    <input
      type="range"
      min="0"
      max="2"
      step="0.05"
      value={look.saturation}
      onchange={(e) => {
        set({ saturation: num(e) });
      }}
    />
  </label>
  <div class="tone">
    <span>Shadows</span>
    <input
      type="color"
      aria-label="Shadow colour"
      value={`#${look.shadows.color}`}
      onchange={(e) => {
        set({ shadows: { color: hex(e) } });
      }}
    />
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      aria-label="Shadow strength"
      value={look.shadows.strength}
      onchange={(e) => {
        set({ shadows: { strength: num(e) } });
      }}
    />
  </div>
  <div class="tone">
    <span>Lights</span>
    <input
      type="color"
      aria-label="Light colour"
      value={`#${look.highlights.color}`}
      onchange={(e) => {
        set({ highlights: { color: hex(e) } });
      }}
    />
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      aria-label="Light strength"
      value={look.highlights.strength}
      onchange={(e) => {
        set({ highlights: { strength: num(e) } });
      }}
    />
  </div>
  <label>
    Balance {look.balance.toFixed(2)}
    <input
      type="range"
      min="-1"
      max="1"
      step="0.05"
      value={look.balance}
      onchange={(e) => {
        set({ balance: num(e) });
      }}
    />
  </label>
  <label>
    Vignette {Math.round(look.vignette.strength * 100)} %
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      value={look.vignette.strength}
      onchange={(e) => {
        set({ vignette: { strength: num(e) } });
      }}
      data-testid="look-vignette"
    />
  </label>
  <label>
    Vignette size {look.vignette.size.toFixed(2)}
    <input
      type="range"
      min="0"
      max="1"
      step="0.05"
      value={look.vignette.size}
      onchange={(e) => {
        set({ vignette: { size: num(e) } });
      }}
    />
  </label>
  <label>
    Glow of lights {look.glow.strength.toFixed(2)}
    <input
      type="range"
      min="0"
      max="2"
      step="0.05"
      value={look.glow.strength}
      onchange={(e) => {
        set({ glow: { strength: num(e) } });
      }}
      data-testid="look-glow"
    />
  </label>
  <label>
    Glow size {look.glow.size.toFixed(1)} cells
    <input
      type="range"
      min="0.25"
      max="5"
      step="0.25"
      value={look.glow.size}
      onchange={(e) => {
        set({ glow: { size: num(e) } });
      }}
    />
  </label>
  <div class="actions"><button onclick={() => (ui.lookOpen = false)}>Close</button></div>
</div>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 5;
    display: grid;
    gap: 6px;
    width: 250px;
    max-height: calc(100% - 64px);
    overflow-y: auto;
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
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  .tone {
    display: grid;
    grid-template-columns: 60px 32px 1fr;
    align-items: center;
    gap: 6px;
    color: #9aa3b2;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  button.active {
    border-color: #6ad0ff;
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
