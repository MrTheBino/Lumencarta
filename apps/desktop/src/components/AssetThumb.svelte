<script lang="ts">
  import type { CatalogEntry } from '@lumencarta/ddpack';
  import type { PackService } from '../editor/packs';

  interface Props {
    entry: CatalogEntry;
    packs: PackService;
    /** Chosen for the scatter brush. */
    chosen?: boolean;
    onchoose?: (entry: CatalogEntry, add: boolean) => void;
  }
  let { entry, packs, chosen = false, onchoose }: Props = $props();

  let url = $state<string | null>(null);
  let failed = $state(false);

  $effect(() => {
    let cancelled = false;
    url = null;
    failed = false;
    void packs.thumbnailUrl(entry).then((u) => {
      if (cancelled) return;
      url = u;
      failed = u === null;
    });
    return () => {
      cancelled = true;
    };
  });

  function dragStart(event: DragEvent): void {
    event.dataTransfer?.setData(
      'application/x-lumencarta-asset',
      JSON.stringify({ pack: entry.packId, path: entry.path, kind: entry.kind }),
    );
    event.dataTransfer?.setData('text/plain', `${entry.packId}/${entry.path}`);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }

  const title = $derived(
    `${entry.name}${entry.footprint ? ` (${String(entry.footprint.width)}×${String(entry.footprint.height)})` : ''}\n${entry.packId} · ${entry.path}${entry.tags.length ? `\nTags: ${entry.tags.join(', ')}` : ''}`,
  );
</script>

<div
  class="thumb"
  class:chosen
  role="button"
  tabindex="0"
  aria-pressed={chosen}
  onclick={(e) => onchoose?.(entry, e.ctrlKey || e.metaKey || e.shiftKey)}
  onkeydown={(e) => {
    if (e.key === 'Enter') onchoose?.(entry, e.ctrlKey || e.metaKey || e.shiftKey);
  }}
  draggable="true"
  ondragstart={dragStart}
  {title}
  data-testid="asset-thumb"
  data-path={entry.path}
>
  {#if url}
    <img src={url} alt={entry.name} draggable="false" />
  {:else if failed}
    <span class="missing">?</span>
  {:else}
    <span class="loading"></span>
  {/if}
  <span class="name">{entry.name}</span>
</div>

<style>
  .thumb.chosen {
    outline: 2px solid #d9a441;
    outline-offset: -2px;
  }
  .thumb {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 96px;
    height: 116px;
    padding: 2px;
    border-radius: 4px;
    cursor: grab;
    background: #1a1e26;
    border: 1px solid transparent;
  }
  .thumb:hover {
    border-color: #d9a441;
  }
  img,
  .missing,
  .loading {
    width: 92px;
    height: 92px;
    object-fit: contain;
    background: repeating-conic-gradient(#20252e 0% 25%, #262c36 0% 50%) 50% / 16px 16px;
  }
  .missing {
    display: grid;
    place-items: center;
    color: #d94a8c;
    font-size: 28px;
  }
  .name {
    width: 92px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: #b9c0cc;
    text-align: center;
  }
</style>
