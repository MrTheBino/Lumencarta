<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const loadable = $derived(ui.packSummaries.filter((s) => s.status === 'loaded'));
  const counts = $derived({
    used: loadable.filter((s) => s.used).length,
    loadable: loadable.length,
    other: ui.packSummaries.length - loadable.length,
  });
  let filter = $state('');
  const shown = $derived.by(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return ui.packSummaries.filter((s) =>
      words.every((w) => `${s.name} ${s.author} ${s.fileName}`.toLowerCase().includes(w)),
    );
  });

  /** Switches one pack on or off for the open map (one undo step). */
  function toggle(id: string, on: boolean): void {
    const used = loadable.filter((s) => s.used && s.id !== null).map((s) => s.id ?? '');
    const next = on ? [...used, id] : used.filter((u) => u !== id);
    // Every pack on: the map follows the folder again (new packs are used too).
    controller.choosePacks(next.length === loadable.length ? null : next);
  }
</script>

<section class="panel" data-testid="packs-panel">
  <header>
    <h2>Packs</h2>
    <button onclick={() => (ui.packsOpen = false)} aria-label="Close">×</button>
  </header>
  <div class="folder">
    <div class="path" title={ui.packsDir ?? ''}>{ui.packsDir ?? 'No pack folder chosen'}</div>
    {#if ui.packsDirSource === 'LUMENCARTA_PACKS_DIR'}
      <div class="hint">Set by the environment variable LUMENCARTA_PACKS_DIR.</div>
    {/if}
    <div class="actions">
      <button disabled={!isTauri()} onclick={() => void controller.choosePacksDir()}>
        Choose folder…
      </button>
      <button disabled={ui.packProgress !== null} onclick={() => void controller.loadPacks()}>
        Reload
      </button>
      <button
        disabled={!isTauri() || ui.packsDir === null}
        title="Copy a Lumencarta pack (.lcpack), e.g. from an artist, into the pack folder"
        onclick={() => void controller.addPackFile()}
        data-testid="packs-add"
      >
        Add pack…
      </button>
    </div>
    <div class="hint">
      Packs are only read, never changed; DungeonDraft packs are never copied. Tick the packs this
      map uses; the choice is saved with the map, and a new map starts with the same packs.
    </div>
  </div>
  {#if ui.packProgress}
    <progress max={ui.packProgress.total || 1} value={ui.packProgress.done}></progress>
    <div class="hint">{ui.packProgress.fileName}</div>
  {:else}
    <div class="summary" data-testid="packs-summary">
      This map uses {counts.used} of {counts.loadable} packs{counts.other
        ? `; ${String(counts.other)} not loadable`
        : ''}.
    </div>
  {/if}
  {#if ui.packsOff.length > 0}
    <div class="off" data-testid="packs-off">
      {#each ui.packsOff as p (p.id)}
        <div>
          {p.elements} element(s) use <strong>{p.name}</strong>:
          {#if p.reason === 'off'}
            switched off for this map.
            <button
              onclick={() => {
                toggle(p.id, true);
              }}
            >
              Switch on
            </button>
          {:else}
            the pack is not in the pack folder.
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  <div class="actions">
    <input placeholder="Search packs…" bind:value={filter} data-testid="packs-search" />
    <button
      onclick={() => {
        controller.choosePacks(null);
      }}
      data-testid="packs-all"
    >
      All on
    </button>
    <button
      onclick={() => {
        controller.choosePacks([]);
      }}
      data-testid="packs-none"
    >
      All off
    </button>
  </div>
  <ul>
    {#each shown as status (status.fileName)}
      <li class={status.status} data-testid="pack-row">
        {#if status.status === 'loaded'}
          <input
            type="checkbox"
            checked={status.used}
            title={status.used ? 'Used by this map: switch off' : 'Not used by this map: switch on'}
            onchange={(e) => {
              toggle(status.id ?? '', e.currentTarget.checked);
            }}
            data-testid="pack-used"
          />
        {:else}
          <span class="badge">{status.status}</span>
        {/if}
        <span class="file">
          {status.name}
          {#if status.status === 'loaded'}
            <small>{status.author} · {status.assets.toLocaleString()} assets</small>
          {:else}
            <small>{status.message}</small>
          {/if}
        </span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 420px;
    max-height: calc(100% - 70px);
    padding: 12px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  header {
    display: flex;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  .path {
    font-family: 'Lumencarta Mono', monospace;
    word-break: break-all;
  }
  .hint,
  small {
    display: block;
    color: #8c95a4;
    font-size: 12px;
  }
  .actions {
    display: flex;
    gap: 6px;
    margin: 6px 0;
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
  button:disabled {
    opacity: 0.4;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
  }
  li {
    display: flex;
    gap: 8px;
    padding: 4px 0;
    border-top: 1px solid #262c36;
  }
  .badge {
    flex: none;
    width: 70px;
    font-size: 11px;
    text-transform: uppercase;
  }
  .off {
    padding: 6px;
    border: 1px solid #6b5a2a;
    border-radius: 4px;
    background: #2a2418;
  }
  .actions input {
    flex: 1;
    min-width: 0;
    background: #11151c;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 6px;
    font: inherit;
  }
  li input[type='checkbox'] {
    margin-top: 2px;
  }
  li.loaded .badge {
    color: #7fb07f;
  }
  li.refused .badge,
  li.error .badge {
    color: #e07a7a;
  }
  li.duplicate .badge {
    color: #d9a441;
  }
  progress {
    width: 100%;
  }
</style>
