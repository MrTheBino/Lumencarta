<script lang="ts">
  import { APP_VERSION } from '../editor/pack-editor.svelte';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  // UI-24: Help → About Lumencarta.
  interface Props {
    ui: EditorUiState;
  }
  let { ui }: Props = $props();

  // Escape closes the dialog only (UI-13); the editor must not also react.
  $effect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ui.aboutOpen = false;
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
    if (e.target === e.currentTarget) ui.aboutOpen = false;
  }}
>
  <div class="dialog" role="dialog" aria-label="About Lumencarta" data-testid="about-dialog">
    <header>
      <h2>Lumencarta</h2>
      <button onclick={() => (ui.aboutOpen = false)} aria-label="Close">×</button>
    </header>
    <p class="version">Version {APP_VERSION}</p>
    <p>
      An open-source editor for tabletop battle maps: rooms, terrain, several floors and roofs, with
      the light baked into the image. It exports for Foundry VTT (Universal VTT and scenes with
      levels), and Claude can build maps with it through MCP.
    </p>
    <p>Released under the MIT licence. Copyright © 2026 the Lumencarta contributors.</p>
    <p>
      The interface uses the Noto fonts (Noto Sans, Noto Sans Mono, Noto Sans Symbols 2, Noto Sans
      Math) under the SIL Open Font License 1.1. Asset packs stay the property of their authors;
      Lumencarta only reads them.
    </p>
    <footer>
      <button onclick={() => (ui.aboutOpen = false)} data-testid="about-close">Close</button>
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
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 440px;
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
    font-size: 16px;
  }
  p {
    margin: 0;
    line-height: 1.45;
  }
  .version {
    color: #8c95a4;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    margin-top: 4px;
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
  header button {
    background: none;
    border: none;
    font-size: 16px;
  }
</style>
