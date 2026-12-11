<script lang="ts">
  import type { EditorUiState } from '../editor/ui-state.svelte';

  // The commands are in the menu bar (UI-23); the top bar keeps what the menu does not have.
  interface Props {
    ui: EditorUiState;
  }
  let { ui }: Props = $props();

  let historyOpen = $state(false);
</script>

<header class="bar" data-testid="top-bar">
  <div class="group areas" role="tablist" aria-label="Area">
    <button
      class:active={ui.area === 'map'}
      role="tab"
      aria-selected={ui.area === 'map'}
      onclick={() => (ui.area = 'map')}
      data-testid="area-map"
    >
      Map
    </button>
    <button
      class:active={ui.area === 'packs'}
      role="tab"
      aria-selected={ui.area === 'packs'}
      onclick={() => (ui.area = 'packs')}
      title="Make and edit your own Lumencarta packs"
      data-testid="area-packs"
    >
      Pack editor
    </button>
  </div>
  <div class="group">
    <div class="history">
      <button
        data-testid="history-toggle"
        onclick={() => (historyOpen = !historyOpen)}
        title="Undo history (shared with Claude via MCP)"
      >
        History ({ui.history.undoSteps.length})
      </button>
      {#if historyOpen}
        <ol class="history-list" data-testid="history-list">
          {#each ui.history.redoSteps.toReversed() as label, i (`r${i}`)}
            <li class="redo">{label}</li>
          {/each}
          {#each ui.history.undoSteps.toReversed() as label, i (`u${i}`)}
            <li class:current={i === 0}>{label}</li>
          {/each}
          <li class="origin">Opened map</li>
        </ol>
      {/if}
    </div>
  </div>

  <div class="spacer"></div>
  {#if ui.recording}
    <span
      class="recording"
      data-testid="recording-indicator"
      title="Stop it in File → Record actions"
    >
      ● Recording
    </span>
  {/if}
  <div class="status" data-testid="status">
    <span>{Math.round(ui.zoom * 100)} %</span>
    {#if ui.cursor}<span>cell {ui.cursor}</span>{/if}
    <span class="name">{ui.history.isDirty ? '• ' : ''}{ui.map?.name ?? ''}</span>
  </div>
</header>

<style>
  .recording {
    color: #ff9090;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 40px;
    padding: 0 10px;
    background: #12151b;
    border-bottom: 1px solid #2c323d;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  .group {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .spacer {
    flex: 1;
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
  button:hover:not(:disabled) {
    background: #2b323e;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
  .history {
    position: relative;
  }
  .history-list {
    position: absolute;
    top: 32px;
    left: 0;
    z-index: 10;
    min-width: 220px;
    max-height: 60vh;
    overflow: auto;
    margin: 0;
    padding: 6px 0;
    list-style: none;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 4px;
  }
  .history-list li {
    padding: 3px 12px;
  }
  .history-list li.current {
    color: #f0c46a;
  }
  .history-list li.redo,
  .history-list li.origin {
    color: #7c8594;
  }
  .status {
    display: flex;
    gap: 14px;
    color: #9aa3b2;
  }
  .status .name {
    color: #d6dae2;
  }
</style>
