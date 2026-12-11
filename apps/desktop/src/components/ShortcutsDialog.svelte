<script lang="ts">
  import { SHORTCUTS, type ShortcutArea } from '../editor/shortcuts';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    ui: EditorUiState;
  }
  let { ui }: Props = $props();

  const mac = navigator.platform.toLowerCase().includes('mac');
  const AREAS: ShortcutArea[] = ['File', 'Edit', 'Selection', 'Drawing', 'Tools', 'View', 'Panels'];
  let filter = $state('');
  const groups = $derived.by(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return AREAS.map((area) => ({
      area,
      items: SHORTCUTS.filter(
        (s) =>
          s.area === area &&
          words.every((w) => `${s.title} ${s.keys} ${area}`.toLowerCase().includes(w)),
      ),
    })).filter((g) => g.items.length > 0);
  });
  const label = (keys: string) => (mac ? keys.replaceAll('Ctrl+', '⌘') : keys);
  // Escape closes the dialog only (UI-13); the editor must not also react (e.g. change the tool).
  $effect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ui.shortcutsOpen = false;
    };
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
    };
  });
</script>

<div
  class="backdrop"
  role="presentation"
  onclick={(e) => {
    if (e.target === e.currentTarget) ui.shortcutsOpen = false;
  }}
>
  <div class="dialog" role="dialog" aria-label="Keyboard shortcuts" data-testid="shortcuts-dialog">
    <header>
      <h2>Keyboard shortcuts</h2>
      <button onclick={() => (ui.shortcutsOpen = false)} aria-label="Close">×</button>
    </header>
    <!-- svelte-ignore a11y_autofocus -->
    <input placeholder="Search…" bind:value={filter} autofocus data-testid="shortcuts-search" />
    <div class="list">
      {#each groups as g (g.area)}
        <h3>{g.area}</h3>
        <table>
          <tbody>
            {#each g.items as s (s.id)}
              <tr data-testid="shortcut-row">
                <td class="keys">
                  {#each label(s.keys).split(' / ') as k, i (k)}
                    {#if i > 0}<span class="or">or</span>{/if}<kbd>{k}</kbd>
                  {/each}
                </td>
                <td>
                  {s.title}
                  {#if s.when === 'selection'}<small>with a selection</small>{/if}
                  {#if s.when === 'drawing'}<small>while drawing</small>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/each}
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0008;
  }
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 520px;
    max-height: calc(100% - 40px);
    padding: 16px;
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
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    color: #8c95a4;
  }
  input {
    background: #11151c;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  .list {
    overflow-y: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  td {
    padding: 3px 4px;
    vertical-align: top;
  }
  .keys {
    width: 200px;
  }
  kbd {
    font-family: 'Lumencarta Mono', monospace;
    background: #222832;
    border: 1px solid #343b47;
    border-radius: 3px;
    padding: 1px 5px;
  }
  small {
    margin-left: 6px;
    color: #8c95a4;
  }
  .or {
    margin: 0 4px;
    color: #8c95a4;
  }
  kbd {
    display: inline-block;
    margin: 1px 0;
  }
  button {
    background: none;
    border: none;
    color: inherit;
    font-size: 16px;
    cursor: pointer;
  }
</style>
