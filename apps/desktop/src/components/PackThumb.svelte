<script lang="ts">
  import type { PackEditor } from '../editor/pack-editor.svelte';

  interface Props {
    editor: PackEditor;
    path: string;
  }
  let { editor, path }: Props = $props();
  const url = $derived(editor.thumbnail(path));
</script>

{#await url}
  <span class="thumb loading"></span>
{:then src}
  {#if src}<img class="thumb" {src} alt="" />{:else}<span class="thumb missing">?</span>{/if}
{/await}

<style>
  .thumb {
    display: block;
    width: 96px;
    height: 96px;
    object-fit: contain;
    background: repeating-conic-gradient(#20252e 0% 25%, #191d24 0% 50%) 0 / 16px 16px;
    border-radius: 3px;
  }
  .missing {
    display: grid;
    place-items: center;
    color: #d94a8c;
  }
</style>
