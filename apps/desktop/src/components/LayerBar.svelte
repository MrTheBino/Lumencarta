<script lang="ts">
  import { resolveActiveLayer, type EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const active = $derived(ui.map ? resolveActiveLayer(ui.map, ui.activeLayerId) : null);
  const floor = $derived(ui.map?.floors.find((f) => f.id === active?.floorId));
  /** Top layer first, as they are drawn over each other. */
  const rows = $derived(
    (floor?.layers ?? []).map((layer, index) => ({ layer, index })).toReversed(),
  );
  const activeLayer = $derived(floor?.layers.find((l) => l.id === active?.layerId));

  let editing = $state<string | null>(null);
  let dragged = $state<string | null>(null);
  let dropAt = $state<number | null>(null);

  function finishRename(layerId: string, name: string): void {
    editing = null;
    controller.renameLayer(layerId, name);
  }

  function drop(index: number): void {
    if (dragged !== null) controller.moveLayer(dragged, index);
    dragged = null;
    dropAt = null;
  }
</script>

<section class="layers" data-testid="layer-bar">
  <header>
    <button
      class="toggle"
      onclick={() => (ui.layersOpen = !ui.layersOpen)}
      aria-expanded={ui.layersOpen}
    >
      {ui.layersOpen ? '▾' : '▸'} Layers
    </button>
    {#if (ui.map?.floors.length ?? 0) > 1}
      <select
        title="Floor"
        value={floor?.id}
        onchange={(e) => {
          controller.setActiveFloor(e.currentTarget.value);
        }}
        data-testid="floor-select"
      >
        {#each ui.map?.floors ?? [] as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
      </select>
    {:else if floor}
      <span class="floor">{floor.name}</span>
    {/if}
  </header>
  {#if ui.layersOpen}
    <ul>
      {#each rows as { layer, index } (layer.id)}
        <li
          class:active={layer.id === active?.layerId}
          class:hidden={!layer.visible}
          class:drop={dropAt === index && dragged !== layer.id}
          draggable={editing !== layer.id}
          ondragstart={(e) => {
            dragged = layer.id;
            e.dataTransfer?.setData('text/plain', layer.id);
          }}
          ondragover={(e) => {
            if (dragged === null) return;
            e.preventDefault();
            dropAt = index;
          }}
          ondragleave={() => {
            if (dropAt === index) dropAt = null;
          }}
          ondrop={(e) => {
            e.preventDefault();
            drop(index);
          }}
          ondragend={() => {
            dragged = null;
            dropAt = null;
          }}
          data-testid="layer-row"
          data-layer={layer.id}
        >
          <button
            class="icon"
            title={layer.visible ? 'Hide layer' : 'Show layer'}
            aria-pressed={layer.visible}
            onclick={() => {
              controller.setLayerVisible(layer.id, !layer.visible);
            }}
            data-testid="layer-visible"
          >
            {layer.visible ? '👁' : '–'}
          </button>
          <button
            class="icon"
            class:on={layer.locked === true}
            title={layer.locked
              ? 'Unlock: allow changes by hand'
              : 'Lock: no changes by hand (tools and selection skip it)'}
            aria-pressed={layer.locked === true}
            onclick={() => {
              controller.setLayerLocked(layer.id, layer.locked !== true);
            }}
            data-testid="layer-lock"
          >
            {layer.locked ? '🔒' : '🔓'}
          </button>
          {#if editing === layer.id}
            <input
              value={layer.name}
              onkeydown={(e) => {
                if (e.key === 'Enter') finishRename(layer.id, e.currentTarget.value);
                if (e.key === 'Escape') editing = null;
              }}
              onblur={(e) => {
                if (editing === layer.id) finishRename(layer.id, e.currentTarget.value);
              }}
              data-testid="layer-name-input"
            />
          {:else}
            <button
              class="name"
              title="Click: make active (new elements go here). Double click: rename. Drag: change order."
              onclick={() => {
                controller.setActiveLayer(layer.id);
              }}
              ondblclick={() => (editing = layer.id)}
              data-testid="layer-name"
            >
              {layer.name}
              <small>{layer.elements.length}</small>
            </button>
          {/if}
        </li>
      {/each}
    </ul>
    <div class="actions">
      <button
        onclick={() => {
          controller.addLayer();
        }}
        title="Add a layer above the active one"
        data-testid="layer-add"
      >
        + Layer
      </button>
      <button
        disabled={!activeLayer || activeLayer.locked === true || (floor?.layers.length ?? 0) < 2}
        onclick={() => {
          if (activeLayer) controller.removeLayer(activeLayer.id);
        }}
        title={activeLayer?.locked
          ? 'The active layer is locked'
          : 'Remove the active layer with its elements (undo brings it back)'}
        data-testid="layer-remove"
      >
        Remove
      </button>
    </div>
  {/if}
</section>

<style>
  .layers {
    position: absolute;
    right: 8px;
    bottom: 8px;
    z-index: 4;
    width: 230px;
    max-height: calc(100% - 16px);
    overflow-y: auto;
    box-sizing: border-box;
    padding: 6px;
    background: #12151bdd;
    border: 1px solid #2c323d;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px system-ui,
      sans-serif;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .toggle {
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    padding: 2px 0;
  }
  .floor {
    color: #8c95a4;
  }
  select,
  input {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    font: inherit;
    min-width: 0;
  }
  ul {
    list-style: none;
    margin: 6px 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 3px;
    border: 1px solid transparent;
    border-radius: 4px;
  }
  li.active {
    border-color: #d9a441;
    background: #2a2418;
  }
  li.hidden .name {
    color: #6c7484;
  }
  li.drop {
    border-top: 2px solid #f0c46a;
  }
  li input {
    flex: 1;
  }
  .icon {
    width: 24px;
    height: 22px;
    padding: 0;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    font-size: 11px;
    cursor: pointer;
  }
  .icon.on {
    border-color: #d9a441;
  }
  .name {
    flex: 1;
    display: flex;
    justify-content: space-between;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    text-align: left;
    padding: 3px 4px;
    cursor: pointer;
  }
  .name small {
    color: #6c7484;
  }
  .actions {
    display: flex;
    gap: 6px;
  }
  .actions button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 8px;
    font: inherit;
    cursor: pointer;
  }
  .actions button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
