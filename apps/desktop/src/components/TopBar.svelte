<script lang="ts">
  import type { EditorController } from '../editor/controller';
  import { keysOf } from '../editor/shortcuts';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  let historyOpen = $state(false);
  const mac = navigator.platform.toLowerCase().includes('mac');
  const keys = (id: string) => keysOf(id, mac);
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
    <button onclick={() => void controller.newMap()} title="New map ({keys('file.new')})">
      New
    </button>
    <button onclick={() => void controller.open()} title="Open… ({keys('file.open')})">Open</button>
    <button onclick={() => void controller.save()} title="Save ({keys('file.save')})">Save</button>
    <button onclick={() => void controller.saveAs()} title="Save as… ({keys('file.saveAs')})">
      Save as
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
      title={ui.history.undoLabel
        ? `Undo ${ui.history.undoLabel} (${keys('edit.undo')})`
        : 'Nothing to undo'}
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
        ? `Redo ${ui.history.redoLabel} (${keys('edit.redo')})`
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
    <button
      onclick={() => (ui.settingsOpen = true)}
      title="Folders, autosave, new map size, grid and snap at start"
      data-testid="settings-button"
    >
      Settings…
    </button>
    <button
      class:recording={ui.recording}
      onclick={() => {
        if (ui.recording) void controller.stopRecording();
        else controller.startRecording();
      }}
      title={ui.recording
        ? 'Stop recording and save the .lcrec file'
        : 'Record actions for a bug report: the map now and every change, saved as a .lcrec file that replays exactly'}
      data-testid="recording-button"
    >
      {ui.recording ? '■ Stop' : '● Rec'}
    </button>
    <button
      onclick={() => (ui.shortcutsOpen = true)}
      title="Keyboard shortcuts ({keys('panel.shortcuts')})"
      data-testid="shortcuts-button"
    >
      ?
    </button>
  </div>

  <div class="group">
    <button
      class:active={ui.propertiesOpen}
      onclick={() => (ui.propertiesOpen = !ui.propertiesOpen)}
      title="Map name, size and grid"
      data-testid="map-button"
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
      class:active={ui.lookOpen}
      onclick={() => (ui.lookOpen = !ui.lookOpen)}
      title="Mood of the map: colour grading, darker edges, glow of lights"
      data-testid="look-button"
    >
      Look…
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
      class:active={ui.settings.floorBelow}
      onclick={() => {
        void controller.toggleFloorBelow();
      }}
      title="Show the floor below faintly under this floor (editor only)"
      data-testid="floor-below-button"
    >
      Floor below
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
  button.recording {
    border-color: #e06060;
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
