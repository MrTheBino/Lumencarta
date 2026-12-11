<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { untrack } from 'svelte';
  import type { EditorController } from '../editor/controller';
  import type { AppSettings } from '../editor/settings';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  /** The values being edited: a copy taken when the dialog opens, saved only with "Save". */
  const initial = untrack(() => $state.snapshot(ui.settings));
  let draft = $state<AppSettings>(structuredClone(initial));
  let autosaveOn = $state(initial.autosaveMinutes > 0);

  const num = (value: string, fallback: number): number =>
    Number.isFinite(Number(value)) && value.trim() !== '' ? Number(value) : fallback;

  async function save(): Promise<void> {
    const next: AppSettings = {
      ...draft,
      autosaveMinutes: autosaveOn ? Math.max(1, draft.autosaveMinutes || 2) : 0,
    };
    if (await controller.saveSettings(next)) ui.settingsOpen = false;
  }
  // Escape closes the dialog only (UI-13); the editor must not also react (e.g. change the tool).
  $effect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ui.settingsOpen = false;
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
    if (e.target === e.currentTarget) ui.settingsOpen = false;
  }}
>
  <div class="dialog" role="dialog" aria-label="Settings" data-testid="settings-dialog">
    <header>
      <h2>Settings</h2>
      <button onclick={() => (ui.settingsOpen = false)} aria-label="Close">×</button>
    </header>

    <h3>Folders</h3>
    <div class="row">
      <span>Packs</span>
      <span class="path" title={ui.packsDir ?? ''}>{ui.packsDir ?? 'No pack folder chosen'}</span>
      <button disabled={!isTauri()} onclick={() => void controller.choosePacksDir()}>
        Choose…
      </button>
    </div>
    {#if ui.packsDirSource === 'LUMENCARTA_PACKS_DIR'}
      <p class="hint">Set by the environment variable LUMENCARTA_PACKS_DIR.</p>
    {/if}
    <div class="row">
      <span>Plugins</span>
      <span class="path" title={ui.pluginsDir}>{ui.pluginsDir}</span>
    </div>

    <h3>Saving</h3>
    <label class="check">
      <input type="checkbox" bind:checked={autosaveOn} data-testid="settings-autosave" />
      Keep a copy of unsaved work every
      <input
        type="number"
        min="1"
        max="60"
        disabled={!autosaveOn}
        value={draft.autosaveMinutes || 2}
        onchange={(e) => {
          draft.autosaveMinutes = num(e.currentTarget.value, 2);
        }}
        data-testid="settings-autosave-minutes"
      />
      minutes
    </label>
    <p class="hint">
      The copy is offered back after a crash; your own file changes only when you save.
    </p>

    <h3>New maps</h3>
    <div class="grid">
      <label>
        Width (cells)
        <input
          type="number"
          min="1"
          max="500"
          value={draft.newMap.widthCells}
          onchange={(e) => {
            draft.newMap.widthCells = num(e.currentTarget.value, draft.newMap.widthCells);
          }}
          data-testid="settings-width"
        />
      </label>
      <label>
        Height (cells)
        <input
          type="number"
          min="1"
          max="500"
          value={draft.newMap.heightCells}
          onchange={(e) => {
            draft.newMap.heightCells = num(e.currentTarget.value, draft.newMap.heightCells);
          }}
          data-testid="settings-height"
        />
      </label>
      <label>
        Pixels per cell
        <input
          type="number"
          min="16"
          max="1024"
          value={draft.newMap.cellSizePx}
          onchange={(e) => {
            draft.newMap.cellSizePx = num(e.currentTarget.value, draft.newMap.cellSizePx);
          }}
          data-testid="settings-cell-size"
        />
      </label>
    </div>

    <h3>At start</h3>
    <label class="check">
      <input type="checkbox" bind:checked={draft.gridAtStart} data-testid="settings-grid" />
      Show the grid
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={draft.snapAtStart} data-testid="settings-snap" />
      Snap to the grid
    </label>

    <footer>
      <button onclick={() => (ui.settingsOpen = false)}>Cancel</button>
      <button class="primary" onclick={() => void save()} data-testid="settings-save">Save</button>
    </footer>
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
    width: 460px;
    max-height: calc(100% - 40px);
    overflow-y: auto;
    padding: 16px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  header,
  footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  footer {
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 12px;
    color: #8c95a4;
  }
  .row {
    display: grid;
    grid-template-columns: 60px 1fr auto;
    gap: 8px;
    align-items: center;
    margin: 4px 0;
  }
  .path {
    font-family: 'Lumencarta Mono', monospace;
    word-break: break-all;
  }
  .hint {
    margin: 4px 0;
    color: #8c95a4;
    font-size: 12px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .grid label {
    display: grid;
    gap: 2px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
  }
  input[type='number'] {
    width: 64px;
    background: #11151c;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 6px;
    font: inherit;
  }
  .grid input[type='number'] {
    width: auto;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 10px;
    font: inherit;
    cursor: pointer;
  }
  button.primary {
    border-color: #d9a441;
  }
  button:disabled {
    opacity: 0.4;
  }
</style>
