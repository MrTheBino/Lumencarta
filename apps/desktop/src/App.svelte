<script lang="ts">
  import { onMount } from 'svelte';
  import { startEditor } from './start';

  let host: HTMLDivElement;

  onMount(() => {
    const running = startEditor(host);
    return () => {
      void running.then((stop) => {
        stop();
      });
    };
  });
</script>

<div class="host" bind:this={host}></div>

<style>
  .host {
    width: 100%;
    height: 100%;
  }
</style>
