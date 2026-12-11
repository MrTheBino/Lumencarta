<script lang="ts">
  import type { EditorUiState } from '../editor/ui-state.svelte';

  let { ui }: { ui: EditorUiState } = $props();
</script>

{#if ui.message}
  <div class="banner {ui.message.kind}" role="alert" data-testid="message">
    <span>{ui.message.text}</span>
    <button onclick={() => (ui.message = null)} aria-label="Dismiss">×</button>
  </div>
{/if}

<style>
  .banner {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    z-index: 20;
    display: flex;
    gap: 12px;
    align-items: center;
    max-width: 70%;
    max-height: 40vh;
    overflow: auto;
    white-space: pre-line; /* one line per item, e.g. import warnings */
    padding: 8px 12px;
    border-radius: 6px;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
    color: #fff;
  }
  .error {
    background: #8a2b2b;
  }
  .info {
    background: #2b4f8a;
  }
  button {
    background: none;
    border: none;
    color: inherit;
    font-size: 16px;
    cursor: pointer;
  }
</style>
