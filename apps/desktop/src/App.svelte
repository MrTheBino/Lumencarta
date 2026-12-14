<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { onMount } from 'svelte';
  import AssetBrowser from './components/AssetBrowser.svelte';
  import ExportPanel from './components/ExportPanel.svelte';
  import TerrainPanel from './components/TerrainPanel.svelte';
  import MoodPanel from './components/MoodPanel.svelte';
  import PathPanel from './components/PathPanel.svelte';
  import LookPanel from './components/LookPanel.svelte';
  import TracingPanel from './components/TracingPanel.svelte';
  import SelectionPanel from './components/SelectionPanel.svelte';
  import ScatterPanel from './components/ScatterPanel.svelte';
  import ShadowPanel from './components/ShadowPanel.svelte';
  import LightPanel from './components/LightPanel.svelte';
  import TextPanel from './components/TextPanel.svelte';
  import LightingPanel from './components/LightingPanel.svelte';
  import LayerBar from './components/LayerBar.svelte';
  import MapPropertiesPanel from './components/MapPropertiesPanel.svelte';
  import PacksPanel from './components/PacksPanel.svelte';
  import PluginsPanel from './components/PluginsPanel.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import ShortcutsDialog from './components/ShortcutsDialog.svelte';
  import PortalMenu from './components/PortalMenu.svelte';
  import PackEditorArea from './components/PackEditorArea.svelte';
  import { PackEditor } from './editor/pack-editor.svelte';
  import { MemoryPackHost } from './editor/pack-host';
  import { tauriPackHost } from './editor/pack-host-tauri';
  import { getCurrentWebview } from '@tauri-apps/api/webview';
  import MessageBanner from './components/MessageBanner.svelte';
  import ToolBar from './components/ToolBar.svelte';
  import TopBar from './components/TopBar.svelte';
  import OutlineLegend from './components/OutlineLegend.svelte';
  import MenuBar from './components/MenuBar.svelte';
  import AboutDialog from './components/AboutDialog.svelte';
  import type { MenuHost } from './editor/menu';
  import type { EditorController } from './editor/controller';
  import UnsavedDialog from './components/UnsavedDialog.svelte';
  import { unsaved } from './editor/unsaved.svelte';
  import { EditorUiState } from './editor/ui-state.svelte';
  import { closeWindow, launchOptions, type Scene } from './host';
  import { startScene } from './start';

  const ui = new EditorUiState();
  // The pack editor (phase 14): Tauri in the app, files in memory in the browser build (tests).
  const memoryPackHost = new MemoryPackHost();
  const packEditor = new PackEditor(isTauri() ? tauriPackHost : memoryPackHost);
  let canvasHost: HTMLDivElement;
  let controller = $state<EditorController | null>(null);
  let scene = $state<Scene | null>(null);

  onMount(() => {
    let stop: (() => void) | undefined;
    void (async () => {
      const options = await launchOptions();
      scene = options.scene;
      const started = await startScene(canvasHost, options.scene, options, ui, options.smoke);
      controller = started.controller;
      stop = started.stop;
      if (import.meta.env.DEV)
        window.__lumencarta = {
          controller: started.controller,
          ui,
          packEditor,
          packHost: memoryPackHost,
          mayQuit,
        };
    })();
    return () => stop?.();
  });

  // Window title shows the map name and unsaved changes.
  $effect(() => {
    const title = ui.title;
    if (isTauri()) void getCurrentWindow().setTitle(title);
    else document.title = title;
  });

  /** Whether the app may close: asks about the map and about the pack editor's pack (UI-29). */
  async function mayQuit(): Promise<boolean> {
    if (!controller) return true;
    if (!(await controller.mayLeaveMap())) return false;
    if (packEditor.dirty) {
      ui.area = 'packs'; // show what the question is about, and why a pack cannot be saved
      if (!(await packEditor.mayLeave())) return false;
    }
    // Left without saving: no recovery copy is offered next time (P11-03).
    if (ui.history.isDirty) await controller.discardRecovery();
    return true;
  }

  // Ask before closing with unsaved changes.
  onMount(() => {
    if (!isTauri()) return;
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await mayQuit())) event.preventDefault();
    });
    return () => {
      void unlisten.then((fn) => {
        fn();
      });
    };
  });

  const isEditor = $derived(scene === 'editor' || scene === 'editor-fixture');

  const host = $derived(controller ? menuHost(controller) : null);

  /** What the menu bar runs (UI-23): the same actions as the buttons and shortcuts. */
  function menuHost(c: EditorController): MenuHost {
    return {
      ui,
      runShortcutAction: (id) => c.runShortcutAction(id),
      toggleFloorBelow: () => c.toggleFloorBelow(),
      toggleRoofs: () => {
        c.toggleRoofs();
      },
      toggleGmTexts: () => {
        c.toggleGmTexts();
      },
      openRecent: (path) => c.openRecent(path),
      clearRecent: () => c.clearRecent(),
      // Closing asks about unsaved changes (onCloseRequested above).
      quit: isTauri() ? () => void closeWindow() : null,
      about: () => {
        ui.aboutOpen = true;
      },
      startOrStopRecording: () => {
        if (ui.recording) void c.stopRecording();
        else c.startRecording();
      },
    };
  }

  // Files dropped from the system onto the pack editor become images of the kind shown.
  onMount(() => {
    if (!isTauri()) return;
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type !== 'drop' || ui.area !== 'packs') return;
      const images = event.payload.paths.filter((p) => /\.(png|webp|jpe?g)$/i.test(p));
      const folders = event.payload.paths.filter((p) => !/\.[a-z0-9]+$/i.test(p));
      // Roof styles (phase 15): each dropped folder with tiles, edge, ridge and hip is one style.
      if (packEditor.kind === 'roofs') {
        for (const dir of folders) void packEditor.addRoofStyle(dir);
        if (images.length > 0)
          packEditor.message = {
            kind: 'info',
            text: 'Drop a folder with tiles, edge, ridge and hip to add a roof style.',
          };
        return;
      }
      const kind = packEditor.kind === 'all' ? 'objects' : packEditor.kind;
      if (images.length > 0) void packEditor.addImages(kind, images);
      for (const dir of folders) void packEditor.addFolder(kind, dir);
    });
    return () => {
      void unlisten.then((fn) => {
        fn();
      });
    };
  });

  const ASSET_MIME = 'application/x-lumencarta-asset';

  function dragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes(ASSET_MIME)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function drop(event: DragEvent): void {
    const data = event.dataTransfer?.getData(ASSET_MIME);
    if (!data || !controller) return;
    event.preventDefault();
    const rect = canvasHost.getBoundingClientRect();
    const asset = JSON.parse(data) as { pack: string; path: string; kind?: string };
    const at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    // Portal assets go onto the nearest wall as doors (phase 4); everything else is placed freely.
    if (asset.kind === 'portals')
      void controller.placePortal(at, { pack: asset.pack, path: asset.path }, 'door');
    else controller.placeAssetAt(at, { pack: asset.pack, path: asset.path });
  }
</script>

<!-- The menu bar sits above the layout (UI-23): the panels inside keep their places. -->
{#if host && isEditor}<MenuBar {host} />{/if}
<div class="layout" class:editor={isEditor} class:with-menu={host !== null && isEditor}>
  {#if controller && isEditor}
    <TopBar {ui} />
  {/if}
  <div class="main">
    {#if isEditor && ui.area === 'packs'}
      <PackEditorArea
        editor={packEditor}
        ontry={() => {
          if (!controller) return;
          const c = controller;
          void packEditor.tryOnMap(async (file) => {
            await c.tryPack(file);
            ui.area = 'map';
          });
        }}
      />
    {/if}
    {#if controller && isEditor && ui.browserOpen}
      <AssetBrowser {controller} {ui} />
    {/if}
    <div class="canvas-area">
      {#if controller && isEditor}
        <ToolBar {controller} {ui} />
        {#if ui.showOutlines}<OutlineLegend />{/if}
        {#if ui.tool === 'terrain'}<TerrainPanel {controller} {ui} />{/if}
        {#if ui.tool === 'mood'}<MoodPanel {ui} />{/if}
        {#if ui.tool === 'path'}<PathPanel {controller} {ui} />{/if}
        {#if ui.tool === 'select'}<SelectionPanel {controller} {ui} />{/if}
        {#if ui.tool === 'scatter'}<ScatterPanel {ui} />{/if}
        {#if ui.tool === 'light'}<LightPanel {ui} packs={controller.packs} />{/if}
        {#if ui.tool === 'text'}<TextPanel {ui} />{/if}
        <PortalMenu {controller} {ui} />
        <LayerBar {controller} {ui} />
      {/if}
      <div
        class="canvas"
        class:fixture={scene === 'editor-fixture'}
        bind:this={canvasHost}
        ondragover={dragOver}
        ondrop={drop}
        oncontextmenu={(e) => {
          e.preventDefault();
        }}
        role="application"
        data-testid="map-canvas"
      ></div>
    </div>
  </div>
  {#if controller && ui.propertiesOpen}
    <MapPropertiesPanel {controller} {ui} />
  {/if}
  {#if controller && ui.shadowsOpen}
    <ShadowPanel {controller} {ui} />
  {/if}
  {#if controller && ui.lightingOpen}
    <LightingPanel {controller} {ui} />
  {/if}
  {#if controller && ui.lookOpen}
    <LookPanel {controller} {ui} />
  {/if}
  {#if controller && ui.tracingOpen}
    <TracingPanel {controller} {ui} />
  {/if}
  {#if controller && ui.exportOpen}
    <ExportPanel {controller} {ui} />
  {/if}
  {#if controller && ui.packsOpen}
    <PacksPanel {controller} {ui} />
  {/if}
  {#if controller && ui.pluginsOpen}
    <PluginsPanel {controller} {ui} />
  {/if}
  {#if controller && ui.settingsOpen}
    <SettingsDialog {controller} {ui} />
  {/if}
  {#if ui.shortcutsOpen}
    <ShortcutsDialog {ui} />
  {/if}
  {#if unsaved.question}
    <UnsavedDialog {...unsaved.question} />
  {/if}
  {#if ui.aboutOpen}
    <AboutDialog {ui} />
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
  .layout.with-menu {
    height: calc(100% - 26px); /* the menu bar above (UI-23) */
  }
  .main {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .canvas-area {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .canvas {
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }
  .canvas.fixture {
    flex: none;
  }
</style>
