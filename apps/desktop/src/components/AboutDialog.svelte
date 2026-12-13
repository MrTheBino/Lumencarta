<script lang="ts">
  import { APP_VERSION } from '../editor/pack-editor.svelte';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  // UI-24: Help → About Lumencarta.
  interface Props {
    ui: EditorUiState;
  }
  let { ui }: Props = $props();

  /** The licences of the libraries in the app (Q-176), loaded when asked for; null: not shown. */
  let licences = $state<string | null>(null);
  async function showLicences(): Promise<void> {
    licences = (await import('../licenses/third-party.txt?raw')).default;
  }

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
    {#if licences !== null}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (scrolled with the keyboard) -->
      <pre class="licences" tabindex="0" data-testid="about-licences-text">{licences}</pre>
    {:else}
      <p class="version">Version {APP_VERSION}</p>
      <p>
        An open-source editor for tabletop battle maps: rooms, terrain, several floors and roofs,
        with the light baked into the image. It exports for Foundry VTT (Universal VTT and scenes
        with levels), and Claude can build maps with it through MCP.
      </p>
      <p>Released under the MIT licence. Copyright © 2026 the Lumencarta contributors.</p>
      <p>
        The interface uses the Noto fonts (Noto Sans, Noto Sans Mono, Noto Sans Symbols 2, Noto Sans
        Math) under the SIL Open Font License 1.1. Asset packs stay the property of their authors;
        Lumencarta only reads them.
      </p>
    {/if}
    <footer>
      {#if licences === null}
        <button onclick={() => void showLicences()} data-testid="about-licences">
          Licences of the libraries
        </button>
      {:else}
        <button onclick={() => (licences = null)}>Back</button>
      {/if}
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
  .licences {
    height: 360px;
    margin: 0;
    padding: 8px;
    overflow: auto;
    background: #12151b;
    border: 1px solid #343b47;
    border-radius: 4px;
    font:
      11px/1.4 'Lumencarta Mono',
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .version {
    color: #8c95a4;
  }
  footer {
    display: flex;
    justify-content: space-between;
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
