<script lang="ts">
  import { ASSET_KINDS, type AssetKind, type CatalogEntry } from '@lumencarta/ddpack';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import AssetThumb from './AssetThumb.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  /** Click chooses an asset for the scatter brush; Ctrl/Shift+click adds or removes it. */
  function choose(e: CatalogEntry, add: boolean): void {
    const item = { pack: e.packId, path: e.path, name: e.name };
    const has = ui.scatterSet.some((a) => a.pack === e.packId && a.path === e.path);
    ui.scatterSet = add
      ? has
        ? ui.scatterSet.filter((a) => !(a.pack === e.packId && a.path === e.path))
        : [...ui.scatterSet, item]
      : [item];
  }

  const TILE_W = 100;
  const TILE_H = 120;

  let text = $state('');
  let kind = $state<AssetKind | ''>('objects');
  let packId = $state('');
  let setName = $state('');
  let scrollTop = $state(0);
  let width = $state(300);
  let height = $state(600);

  const summary = $derived(ui.catalog.summary());

  const results: CatalogEntry[] = $derived.by(() => {
    return ui.catalog.searchAll({
      text,
      ...(kind && { kinds: [kind] }),
      ...(packId && { packIds: [packId] }),
      ...(setName && { set: setName }),
    });
  });

  const columns = $derived(Math.max(1, Math.floor(width / TILE_W)));
  const rows = $derived(Math.ceil(results.length / columns));
  const firstRow = $derived(Math.max(0, Math.floor(scrollTop / TILE_H) - 1));
  const lastRow = $derived(Math.min(rows, Math.ceil((scrollTop + height) / TILE_H) + 1));
  const visible = $derived(results.slice(firstRow * columns, lastRow * columns));

  let viewport: HTMLDivElement | undefined = $state();

  // Back to the top whenever the results change (new filters or reloaded packs).
  $effect(() => {
    if (results.length >= 0 && viewport) viewport.scrollTop = 0;
  });
</script>

<aside class="browser" data-testid="asset-browser">
  <div class="filters">
    <input
      type="search"
      placeholder="Search assets…"
      bind:value={text}
      data-testid="asset-search"
    />
    <div class="row">
      <select bind:value={kind} title="Asset kind" data-testid="asset-kind">
        <option value="">All kinds</option>
        {#each ASSET_KINDS as k (k)}
          <option value={k}>{k}{summary.kinds[k] ? ` (${String(summary.kinds[k])})` : ''}</option>
        {/each}
      </select>
      <select bind:value={packId} title="Pack">
        <option value="">All packs</option>
        {#each summary.packs as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </div>
    {#if summary.sets.length > 0}
      <select bind:value={setName} title="Set">
        <option value="">All sets</option>
        {#each summary.sets as s (s)}
          <option value={s}>{s}</option>
        {/each}
      </select>
    {/if}
    <div class="count" data-testid="asset-count">
      {#if ui.packProgress}
        Loading packs… {ui.packProgress.done}/{ui.packProgress.total}
      {:else if summary.packs.length === 0 && ui.packSummaries.some((p) => p.status === 'loaded')}
        This map uses no packs. <button class="link" onclick={() => (ui.packsOpen = true)}>
          Choose packs
        </button>
      {:else if summary.packs.length === 0}
        No packs loaded. <button class="link" onclick={() => (ui.packsOpen = true)}>
          Choose a pack folder
        </button>
      {:else}
        {results.length.toLocaleString()} assets ·
        {#if kind === 'portals'}drop onto a wall to place a door or window
        {:else}drag onto the map{#if kind === 'objects'}
            · doors for walls: kind "portals"{/if}{/if}
      {/if}
    </div>
  </div>
  <div
    class="grid-viewport"
    bind:this={viewport}
    bind:clientWidth={width}
    bind:clientHeight={height}
    onscroll={(e) => (scrollTop = e.currentTarget.scrollTop)}
  >
    <div class="grid" style:height="{rows * TILE_H}px">
      {#each visible as entry, i (`${entry.packId}\0${entry.path}`)}
        {@const index = firstRow * columns + i}
        <div
          class="cell"
          style:left="{(index % columns) * TILE_W}px"
          style:top="{Math.floor(index / columns) * TILE_H}px"
        >
          <AssetThumb
            {entry}
            packs={controller.packs}
            chosen={ui.scatterSet.some((a) => a.pack === entry.packId && a.path === entry.path)}
            onchoose={choose}
          />
        </div>
      {/each}
    </div>
  </div>
</aside>

<style>
  .browser {
    display: flex;
    flex-direction: column;
    width: 330px;
    min-width: 230px;
    background: #12151b;
    border-right: 1px solid #2c323d;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  .filters {
    display: grid;
    gap: 6px;
    padding: 8px;
    border-bottom: 1px solid #2c323d;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  input,
  select {
    min-width: 0;
    background: #1a1e26;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  .count {
    color: #9aa3b2;
    font-size: 12px;
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: #f0c46a;
    cursor: pointer;
    font: inherit;
    text-decoration: underline;
  }
  .grid-viewport {
    flex: 1;
    overflow-y: auto;
    position: relative;
  }
  .grid {
    position: relative;
  }
  .cell {
    position: absolute;
    width: 100px;
    height: 120px;
    display: grid;
    place-items: center;
  }
</style>
