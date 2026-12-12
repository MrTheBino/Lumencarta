<script lang="ts">
  import {
    BUILTIN_TEXTURES,
    isTerrainElement,
    type SlotNumber,
    type SurfaceColor,
    type TextureRef,
  } from '@lumencarta/core';
  import { resolveActiveLayer, type EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import ColorFields from './ColorFields.svelte';
  import TexturePicker from './TexturePicker.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const nameOf = (ref: TextureRef) =>
    'builtin' in ref
      ? (BUILTIN_TEXTURES.find((t) => t.id === ref.builtin)?.title ?? ref.builtin)
      : (ref.path.split('/').pop() ?? ref.path);

  /** The terrain of the active layer (none until the first stroke: built-in defaults). */
  const terrain = $derived.by(() => {
    const map = ui.map;
    const target = map ? resolveActiveLayer(map, ui.activeLayerId) : null;
    const layer = map?.floors
      .find((f) => f.id === target?.floorId)
      ?.layers.find((l) => l.id === target?.layerId);
    return layer?.elements.find(isTerrainElement);
  });
  const slots = $derived<readonly TextureRef[]>(
    terrain?.slots ??
      BUILTIN_TEXTURES.filter((t) => t.kind === 'terrain').map((t) => ({ builtin: t.id })),
  );

  const current = $derived(slots[ui.terrainSlot - 1]);

  function chooseTexture(ref: TextureRef | null): void {
    if (ref) controller.setTerrainSlot(ui.terrainSlot, ref);
  }
</script>

<div class="panel" data-testid="terrain-panel">
  <h2>Terrain</h2>
  <div class="slots" role="radiogroup" aria-label="Terrain slot">
    {#each [1, 2, 3, 4, 5, 6, 7, 8] as n (n)}
      {@const ref = slots[n - 1]}
      <button
        class:active={ui.terrainSlot === n}
        title={ref
          ? `${String(n)}: ${nameOf(ref)}${n === 1 ? ' (base; painting it erases)' : ''}`
          : `${String(n)}: choose a texture to use this slot`}
        data-testid="terrain-slot-{n}"
        onclick={() => (ui.terrainSlot = n)}
      >
        {n}
      </button>
    {/each}
  </div>
  <p class="name">{current ? nameOf(current) : 'No texture yet'}</p>
  <label>
    Texture of slot {ui.terrainSlot}
    <TexturePicker
      {ui}
      packs={controller.packs}
      kind="terrain"
      label="Terrain texture"
      value={current ?? null}
      testid="terrain-texture"
      onchoose={chooseTexture}
    />
  </label>
  {#if current}
    <ColorFields
      value={terrain?.colors?.[String(ui.terrainSlot) as SlotNumber]}
      title={`Colours of slot ${String(ui.terrainSlot)}`}
      testid="terrain-color"
      onchange={(color: SurfaceColor | null) => {
        controller.setTerrainColor(ui.terrainSlot, color);
      }}
    />
  {/if}
  <label>
    Size {ui.brushSize.toFixed(1)} cells
    <input
      type="range"
      min="0.25"
      max="12"
      step="0.25"
      bind:value={ui.brushSize}
      data-testid="brush-size"
    />
  </label>
  <label>
    Softness {Math.round(ui.brushSoftness * 100)} %
    <input type="range" min="0" max="1" step="0.05" bind:value={ui.brushSoftness} />
  </label>
  <label>
    Opacity {Math.round(ui.brushOpacity * 100)} %
    <input type="range" min="0.05" max="1" step="0.05" bind:value={ui.brushOpacity} />
  </label>
  <label>
    Fray {Math.round(ui.brushFray * 100)} %
    <input type="range" min="0" max="1" step="0.05" bind:value={ui.brushFray} />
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
  .slots {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 3px;
  }
  .slots button {
    height: 24px;
    padding: 0;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    cursor: pointer;
  }
  .slots button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
  .name {
    margin: 0;
    color: #9aa3b2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
</style>
