<script lang="ts">
  import {
    lightTextureKey,
    lightTextureOptions,
    type LightChange,
    type LightValues,
  } from '../editor/light-options';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    ui: EditorUiState;
    values: LightValues;
    /** One change (one undo step for placed lights). */
    onchange: (change: LightChange) => void;
  }
  let { ui, values, onchange }: Props = $props();

  const options = $derived(lightTextureOptions(ui, values.texture));
</script>

<label class="row">
  Colour
  <input
    type="color"
    value={`#${values.color}`}
    onchange={(e) => {
      onchange({ color: e.currentTarget.value.slice(1).toLowerCase() });
    }}
    data-testid="light-color"
  />
</label>
<label>
  Range {values.range.toFixed(1)} cells
  <input
    type="range"
    min="0.5"
    max="20"
    step="0.5"
    value={values.range}
    onchange={(e) => {
      onchange({ range: Number(e.currentTarget.value) });
    }}
    data-testid="light-range"
  />
</label>
<label>
  Intensity {values.intensity.toFixed(2)}
  <input
    type="range"
    min="0"
    max="4"
    step="0.05"
    value={values.intensity}
    onchange={(e) => {
      onchange({ intensity: Number(e.currentTarget.value) });
    }}
    data-testid="light-intensity"
  />
</label>
<label>
  Texture
  <select
    value={lightTextureKey(values.texture)}
    onchange={(e) => {
      const o = options.find((x) => x.key === e.currentTarget.value);
      if (o) onchange({ texture: o.ref });
    }}
    data-testid="light-texture"
  >
    {#each options as o (o.key)}<option value={o.key}>{o.title}</option>{/each}
  </select>
</label>
{#if values.rotation !== undefined}
  <label>
    Rotation °
    <input
      type="number"
      step="15"
      value={Math.round(values.rotation * 10) / 10}
      onchange={(e) => {
        const v = Number(e.currentTarget.value);
        if (e.currentTarget.value.trim() !== '' && Number.isFinite(v)) onchange({ rotation: v });
      }}
    />
  </label>
{/if}
{#if values.shadows !== undefined}
  <label class="check">
    <input
      type="checkbox"
      checked={values.shadows}
      onchange={(e) => {
        onchange({ shadows: e.currentTarget.checked });
      }}
      data-testid="light-shadows"
    /> Walls cast shadows
  </label>
{/if}
{#if values.bake !== undefined}
  <label class="check">
    <input
      type="checkbox"
      checked={values.bake}
      onchange={(e) => {
        onchange({ bake: e.currentTarget.checked });
      }}
    /> Bake into the image
  </label>
{/if}
{#if values.export !== undefined}
  <label class="check">
    <input
      type="checkbox"
      checked={values.export}
      onchange={(e) => {
        onchange({ export: e.currentTarget.checked });
      }}
    /> Export to Foundry
  </label>
{/if}

<style>
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  label.check,
  label.row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input[type='number'],
  select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 2px 4px;
    font: inherit;
    min-width: 0;
  }
  option {
    background: #12151b;
    color: #d6dae2;
  }
</style>
