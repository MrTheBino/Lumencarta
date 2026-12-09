<script lang="ts">
  import { BUILTIN_TEXTURES, isTerrainElement, type TextureRef } from '@lumencarta/core';
  import { resolveActiveLayer, type EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const keyOf = (ref: TextureRef) =>
    'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;
  const nameOf = (ref: TextureRef) =>
    'builtin' in ref
      ? (BUILTIN_TEXTURES.find((t) => t.id === ref.builtin)?.title ?? ref.builtin)
      : (ref.path.split('/').pop() ?? ref.path);

  /** The terrain of the active layer (none until the first stroke: built-in defaults). */
  const slots = $derived.by((): readonly TextureRef[] => {
    const map = ui.map;
    const target = map ? resolveActiveLayer(map, ui.activeLayerId) : null;
    const layer = map?.floors
      .find((f) => f.id === target?.floorId)
      ?.layers.find((l) => l.id === target?.layerId);
    const terrain = layer?.elements.find(isTerrainElement);
    return (
      terrain?.slots ??
      BUILTIN_TEXTURES.filter((t) => t.kind === 'terrain').map((t) => ({ builtin: t.id }))
    );
  });

  let filter = $state('');
  const choices = $derived.by(() => {
    const builtins = BUILTIN_TEXTURES.filter((t) => t.kind === 'terrain').map((t) => ({
      key: keyOf({ builtin: t.id }),
      ref: { builtin: t.id },
      title: t.title,
    }));
    const packs = ui.catalog
      .searchAll({ kinds: ['terrain'], text: filter })
      .slice(0, 300)
      .map((e) => ({
        key: keyOf({ pack: e.packId, path: e.path }),
        ref: { pack: e.packId, path: e.path },
        title: `${e.name} (${e.packId})`,
      }));
    return [...builtins, ...packs];
  });
  const current = $derived(slots[ui.terrainSlot - 1]);

  function choose(key: string): void {
    const choice = choices.find((c) => c.key === key);
    if (choice) controller.setTerrainSlot(ui.terrainSlot, choice.ref);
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
    <input placeholder="Filter pack terrain…" bind:value={filter} />
    <select
      value={current ? keyOf(current) : ''}
      onchange={(e) => {
        choose(e.currentTarget.value);
      }}
      data-testid="terrain-texture"
    >
      {#if !current}<option value="">Choose…</option>{/if}
      {#each choices as c (c.key)}<option value={c.key}>{c.title}</option>{/each}
    </select>
  </label>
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
      12px system-ui,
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
  input:not([type='range']),
  select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 2px 4px;
    font: inherit;
  }
  option {
    background: #12151b;
    color: #d6dae2;
  }
</style>
