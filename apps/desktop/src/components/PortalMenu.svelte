<script lang="ts">
  import { isPortalElement } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const portal = $derived.by(() => {
    const id = ui.portalMenu?.id;
    const e = ui.map?.floors
      .flatMap((f) => f.layers.flatMap((l) => l.elements))
      .find((x) => x.id === id);
    return e && isPortalElement(e) ? e : null;
  });

  function set(params: Record<string, unknown>): void {
    if (!portal) return;
    controller.dispatch({ type: 'portal.setState', params: { id: portal.id, ...params } });
    ui.portalMenu = null;
  }
</script>

{#if ui.portalMenu && portal}
  <div
    class="menu"
    style:left="{ui.portalMenu.x + 8}px"
    style:top="{ui.portalMenu.y + 8}px"
    data-testid="portal-menu"
    role="menu"
  >
    <div class="title">
      {portal.portal === 'window'
        ? 'Window'
        : portal.portal === 'secret-door'
          ? 'Secret door'
          : 'Door'} · {portal.state}
    </div>
    {#if portal.portal !== 'window'}
      <button
        onclick={() => {
          set({ state: portal.state === 'open' ? 'closed' : 'open' });
        }}
      >
        {portal.state === 'open' ? 'Close' : 'Open'}
      </button>
      <button
        onclick={() => {
          set({ state: portal.state === 'locked' ? 'closed' : 'locked' });
        }}
      >
        {portal.state === 'locked' ? 'Unlock' : 'Lock'}
      </button>
      <button
        onclick={() => {
          set({ portal: portal.portal === 'secret-door' ? 'door' : 'secret-door' });
        }}
      >
        {portal.portal === 'secret-door' ? 'Make normal door' : 'Make secret door'}
      </button>
    {/if}
    <button
      onclick={() => {
        set({ flip: !portal.flip });
      }}
    >
      Flip
    </button>
    <button
      class="danger"
      onclick={() => {
        controller.dispatch({ type: 'element.remove', params: { id: portal.id } });
        ui.portalMenu = null;
      }}
    >
      Delete
    </button>
  </div>
{/if}

<style>
  .menu {
    position: absolute;
    z-index: 8;
    display: grid;
    gap: 3px;
    min-width: 150px;
    padding: 6px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
  }
  .title {
    color: #9aa3b2;
    padding: 2px 4px 4px;
  }
  button {
    text-align: left;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 8px;
    font: inherit;
    cursor: pointer;
  }
  button.danger {
    color: #e07a7a;
  }
</style>
