<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const counts = $derived({
    loaded: ui.packStatuses.filter((s) => s.status === 'loaded').length,
    other: ui.packStatuses.filter((s) => s.status !== 'loaded').length,
  });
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
    </div>
    <div class="hint">Packs are only read, never changed or copied.</div>
  </div>
  {#if ui.packProgress}
    <progress max={ui.packProgress.total || 1} value={ui.packProgress.done}></progress>
    <div class="hint">{ui.packProgress.fileName}</div>
  {:else}
    <div class="summary">
      {counts.loaded} loaded{counts.other ? `, ${String(counts.other)} not loaded` : ''}
    </div>
  {/if}
  <ul>
    {#each ui.packStatuses as status (status.fileName)}
      <li class={status.status}>
        <span class="badge">{status.status}</span>
        <span class="file">
          {status.status === 'loaded' ? status.pack.info.name : status.fileName}
          {#if status.status === 'loaded'}
            <small>
              {status.pack.info.author} · {status.pack.textures.length.toLocaleString()} assets
            </small>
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
      13px system-ui,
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
    font-family: monospace;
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
