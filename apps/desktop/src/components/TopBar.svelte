<script lang="ts">
  import { resolveActiveLayer, type EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  let historyOpen = $state(false);
  const activeLayerId = $derived(
    ui.map ? (resolveActiveLayer(ui.map, ui.activeLayerId)?.layerId ?? '') : '',
  );
  const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+';
</script>

<header class="bar" data-testid="top-bar">
  <div class="group">
    <button onclick={() => void controller.newMap()} title="New map ({mod}N)">New</button>
    <button onclick={() => void controller.open()} title="Open… ({mod}O)">Open</button>
    <button onclick={() => void controller.save()} title="Save ({mod}S)">Save</button>
    <button onclick={() => void controller.saveAs()} title="Save as… ({mod}Shift+S)">
      Save as
    </button>
    <button
      onclick={() => void controller.importDungeondraft()}
      title="Import walls and doors of a DungeonDraft map"
      data-testid="import-button"
    >
      Import…
    </button>
    <button
      class:active={ui.exportOpen}
      onclick={() => (ui.exportOpen = !ui.exportOpen)}
      title="Export as image or Universal VTT (.dd2vtt) for Foundry"
      data-testid="export-button"
    >
      Export…
    </button>
  </div>

  <div class="group">
    <button
      data-testid="undo"
      disabled={!ui.history.canUndo}
      onclick={() => {
        controller.undo();
      }}
      title={ui.history.undoLabel ? `Undo ${ui.history.undoLabel} (${mod}Z)` : 'Nothing to undo'}
    >
      ↶ Undo
    </button>
    <button
      data-testid="redo"
      disabled={!ui.history.canRedo}
      onclick={() => {
        controller.redo();
      }}
      title={ui.history.redoLabel
        ? `Redo ${ui.history.redoLabel} (${mod}Shift+Z)`
        : 'Nothing to redo'}
    >
      ↷ Redo
    </button>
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

  <div class="group">
    <button
      class:active={ui.browserOpen}
      onclick={() => (ui.browserOpen = !ui.browserOpen)}
      title="Show or hide the asset browser"
    >
      Assets
    </button>
    <button
      onclick={() => (ui.packsOpen = !ui.packsOpen)}
      title="Pack folder and loaded packs"
      data-testid="packs-button"
    >
      Packs…
    </button>
    <button
      onclick={() => (ui.pluginsOpen = !ui.pluginsOpen)}
      title="Installed plugins, their commands and permissions"
      data-testid="plugins-button"
    >
      Plugins…
    </button>
    <label class="layer" title="Layer that new assets are placed on">
      Layer
      <select
        data-testid="layer-select"
        value={activeLayerId}
        onchange={(e) => {
          controller.setActiveLayer(e.currentTarget.value);
        }}
      >
        {#each ui.map?.floors ?? [] as floor (floor.id)}
          <optgroup label={floor.name}>
            {#each floor.layers.toReversed() as layer (layer.id)}
              <option value={layer.id}>{layer.name}{layer.visible ? '' : ' (hidden)'}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </label>
  </div>

  <div class="group">
    <button
      onclick={() => (ui.propertiesOpen = !ui.propertiesOpen)}
      title="Map name, size and grid"
    >
      Map…
    </button>
    <button
      class:active={ui.shadowsOpen}
      onclick={() => (ui.shadowsOpen = !ui.shadowsOpen)}
      title="Object and wall shadows of the map"
      data-testid="shadows-button"
    >
      Shadows…
    </button>
    <button
      class:active={ui.lightingOpen}
      onclick={() => (ui.lightingOpen = !ui.lightingOpen)}
      title="Ambient light, baking and how lights go to Foundry"
      data-testid="lighting-button"
    >
      Lighting…
    </button>
    <button
      class:active={ui.gridVisible}
      onclick={() => {
        controller.toggleGrid();
      }}
      title="Show or hide the grid (G)"
    >
      Grid
    </button>
    <button
      class:active={ui.snap}
      onclick={() => {
        controller.toggleSnap();
      }}
      title="Snap to grid (S)"
    >
      Snap
    </button>
    <button
      onclick={() => {
        controller.fit();
      }}
      title="Fit map to window (F)"
    >
      Fit
    </button>
  </div>

  <div class="spacer"></div>
  <div class="status" data-testid="status">
    <span>{Math.round(ui.zoom * 100)} %</span>
    {#if ui.cursor}<span>cell {ui.cursor}</span>{/if}
    <span class="name">{ui.history.isDirty ? '• ' : ''}{ui.map?.name ?? ''}</span>
  </div>
</header>

<style>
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
      13px system-ui,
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
  .layer {
    display: flex;
    gap: 4px;
    align-items: center;
    color: #9aa3b2;
  }
  .layer select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 4px;
    font: inherit;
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
