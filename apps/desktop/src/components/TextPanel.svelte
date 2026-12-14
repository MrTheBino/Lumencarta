<script lang="ts">
  import { onMount } from 'svelte';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import { TEXT_STYLES, type TextChange } from '../editor/text-options';
  import TextFields from './TextFields.svelte';

  let { ui }: { ui: EditorUiState } = $props();
  let panel: HTMLElement;

  // Typing starts at once: the words are what a new text needs first.
  onMount(() => {
    panel.querySelector('textarea')?.focus();
  });

  function change(c: TextChange): void {
    ui.textStyle = { ...ui.textStyle, ...c };
  }
</script>

<div class="panel" bind:this={panel} data-testid="text-panel">
  <h2>Text</h2>
  <p class="hint">Type the text, then click on the map. Select it (E) to change it.</p>
  <div class="styles" role="group" aria-label="Ready looks">
    {#each TEXT_STYLES as s (s.id)}
      <button
        onclick={() => {
          change(s.values);
        }}
        data-testid={`text-style-${s.id}`}
      >
        {s.title}
      </button>
    {/each}
  </div>
  <TextFields values={ui.textStyle} live onchange={change} />
</div>

<style>
  .panel {
    position: absolute;
    top: 8px;
    left: 60px;
    z-index: 4;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    width: 230px;
    padding: 8px 10px;
    background: #12151bdd;
    border: 1px solid #2c323d;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 13px;
  }
  .hint {
    margin: 0;
    color: #9aa3b2;
  }
  .styles {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 6px;
    font: inherit;
    cursor: pointer;
  }
</style>
