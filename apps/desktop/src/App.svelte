<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { onMount } from 'svelte';
  import MapPropertiesPanel from './components/MapPropertiesPanel.svelte';
  import MessageBanner from './components/MessageBanner.svelte';
  import TopBar from './components/TopBar.svelte';
  import type { EditorController } from './editor/controller';
  import { confirmDiscard } from './editor/files';
  import { EditorUiState } from './editor/ui-state.svelte';
  import { launchOptions, type Scene } from './host';
  import { startScene } from './start';

  const ui = new EditorUiState();
  let canvasHost: HTMLDivElement;
  let controller = $state<EditorController | null>(null);
  let scene = $state<Scene | null>(null);

  onMount(() => {
    let stop: (() => void) | undefined;
    void (async () => {
      const options = await launchOptions();
      scene = options.scene;
      const started = await startScene(canvasHost, options.scene, options.perfSprites, ui);
      controller = started.controller;
      stop = started.stop;
      if (import.meta.env.DEV) window.__lumencarta = { controller: started.controller };
    })();
    return () => stop?.();
  });

  // Window title shows the map name and unsaved changes.
  $effect(() => {
    const title = ui.title;
    if (isTauri()) void getCurrentWindow().setTitle(title);
    else document.title = title;
  });

  // Ask before closing with unsaved changes.
  onMount(() => {
    if (!isTauri()) return;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (ui.history.isDirty && !(await confirmDiscard())) event.preventDefault();
    });
    return () => {
      void unlisten.then((fn) => {
        fn();
      });
    };
  });

  const isEditor = $derived(scene === 'editor' || scene === 'editor-fixture');
</script>

<div class="layout" class:editor={isEditor}>
  {#if controller && isEditor}
    <TopBar {controller} {ui} />
  {/if}
  <div class="canvas" class:fixture={scene === 'editor-fixture'} bind:this={canvasHost}></div>
  {#if controller && ui.propertiesOpen}
    <MapPropertiesPanel {controller} {ui} />
  {/if}
  <MessageBanner {ui} />
</div>

<style>
  .layout {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .canvas {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .canvas.fixture {
    flex: none;
  }
</style>
