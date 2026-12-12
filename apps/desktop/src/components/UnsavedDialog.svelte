<script lang="ts">
  import { onMount } from 'svelte';
  import { unsaved } from '../editor/unsaved.svelte';

  // UI-29: asks before unsaved work is left. Escape keeps it; "Save" has the focus.
  interface Props {
    what: 'map' | 'pack';
    name: string;
  }
  let { what, name }: Props = $props();
  let save: HTMLButtonElement | undefined = $state();

  onMount(() => {
    const before = document.activeElement;
    save?.focus();
    const key = (event: KeyboardEvent): void => {
      // No key reaches the editor behind (e.g. Delete, or a tool's letter).
      event.stopImmediatePropagation();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      unsaved.answer('cancel');
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      if (before instanceof HTMLElement) before.focus();
    };
  });
</script>

<div class="backdrop" role="presentation">
  <div
    class="dialog"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="unsaved-title"
    aria-describedby="unsaved-text"
    data-testid="unsaved-dialog"
  >
    <h2 id="unsaved-title">Save the changes to “{name}”?</h2>
    <p id="unsaved-text">If you don’t save, the changes to this {what} are lost.</p>
    <footer>
      <button
        onclick={() => {
          unsaved.answer('discard');
        }}
        data-testid="unsaved-discard"
      >
        Don’t save
      </button>
      <span class="space"></span>
      <button
        onclick={() => {
          unsaved.answer('cancel');
        }}
        data-testid="unsaved-cancel"
      >
        Cancel
      </button>
      <button
        class="primary"
        bind:this={save}
        onclick={() => {
          unsaved.answer('save');
        }}
        data-testid="unsaved-save"
      >
        Save
      </button>
    </footer>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50; /* above every other dialog and the menu */
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0008;
  }
  .dialog {
    display: grid;
    gap: 10px;
    width: 400px;
    padding: 16px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
    line-height: 1.45;
  }
  footer {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }
  .space {
    flex: 1;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 5px 12px;
    font: inherit;
    cursor: pointer;
  }
  .primary {
    border-color: #c8963c;
    color: #f0c46a;
  }
  button:focus-visible {
    outline: 2px solid #f0c46a;
    outline-offset: 1px;
  }
</style>
