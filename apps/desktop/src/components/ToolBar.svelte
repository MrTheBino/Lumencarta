<script lang="ts">
  import type { TextureRef } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import TexturePicker from './TexturePicker.svelte';
  import type { ShapeKind, ToolKind } from '../editor/tools';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const tools: { id: ToolKind; label: string; key: string; title: string }[] = [
    { id: 'navigate', label: '✥', key: 'V', title: 'Navigate: drag to pan' },
    {
      id: 'select',
      label: '⬚',
      key: 'E',
      title:
        'Select: click any element to change it (panel); drag to move; Shift+click adds objects; Delete, X mirror, [ ] order, Ctrl+D duplicate',
    },
    { id: 'room', label: '▣', key: 'R', title: 'Room: draw a room; overlapping rooms merge' },
    { id: 'subtract', label: '⊟', key: 'C', title: 'Cut: cut a shape out of rooms' },
    {
      id: 'wall',
      label: '╱',
      key: 'W',
      title: 'Wall: click points, Enter for an open wall, click the first point to close',
    },
    { id: 'door', label: '⊓', key: 'D', title: 'Door: click on a wall (also curved walls)' },
    { id: 'window', label: '▯', key: 'O', title: 'Window: click on a wall' },
    {
      id: 'move',
      label: '⇲',
      key: 'M',
      title: 'Move: drag a room or wall; its doors move with it',
    },
    {
      id: 'path',
      label: '〰',
      key: 'P',
      title:
        'Path: click points of a smooth road or river; Enter ends it, clicking the first point closes it',
    },
    {
      id: 'floor',
      label: '▦',
      key: 'L',
      title:
        'Floor: paint floor without walls (shapes like rooms); same floor merges. "Erase" cuts floor away',
    },
    {
      id: 'water',
      label: '≈',
      key: 'A',
      title:
        'Water: draw a lake (shapes like rooms); touching water merges. "Cut island" cuts instead',
    },
    {
      id: 'scatter',
      label: '⁘',
      key: 'B',
      title:
        'Scatter: paint objects chosen in the browser (click; Ctrl+click adds) – one stroke = one undo step',
    },
    {
      id: 'light',
      label: '☀',
      key: 'I',
      title: 'Light: click to place a light, drag to set its range (light shows in the map)',
    },
    {
      id: 'terrain',
      label: '◍',
      key: 'T',
      title: 'Terrain: paint terrain textures with a soft brush (one stroke = one undo step)',
    },
  ];
  const shapes: { id: ShapeKind; label: string; title: string }[] = [
    { id: 'rectangle', label: '▭', title: 'Rectangle: drag' },
    { id: 'ellipse', label: '◯', title: 'Ellipse: drag (Shift: circle)' },
    {
      id: 'polygon',
      label: '⬠',
      title: 'Polygon: click points, click the first point or press Enter',
    },
    { id: 'curve', label: '∿', title: 'Curve: click points of a smooth outline, Enter to finish' },
  ];

  const packs = $derived(controller.packs);

  function chooseWall(ref: TextureRef | null): void {
    if (ref) ui.wallStyle = ref;
  }
  function choosePortal(ref: TextureRef | null): void {
    if (!ref) return;
    if (ui.tool === 'door') ui.doorStyle = ref;
    else ui.windowStyle = ref;
  }
  function choosePattern(ref: TextureRef | null): void {
    if (ref) ui.patternStyle = ref;
  }
  function choosePath(ref: TextureRef | null): void {
    if (!ref) return;
    ui.pathStyle = ref;
    // With a path selected, the texture applies to it (one undo step).
    if (ui.selectedPath) controller.updateSelectedPath({ texture: ref });
  }
  function chooseFloor(ref: TextureRef | null): void {
    ui.floorStyle = ref;
  }
  function chooseFill(ref: TextureRef | null): void {
    ui.roomFill = ref;
  }
</script>

<div class="toolbar" data-testid="toolbar">
  {#each tools as t (t.id)}
    <button
      class:active={ui.tool === t.id}
      title="{t.title} ({t.key})"
      data-testid="tool-{t.id}"
      onclick={() => {
        controller.setTool(t.id);
      }}
    >
      {t.label}
    </button>
  {/each}
  {#if ui.tool === 'room' || ui.tool === 'subtract' || ui.tool === 'water' || ui.tool === 'floor'}
    <hr />
    {#each shapes as s (s.id)}
      <button
        class:active={ui.shape === s.id}
        title={s.title}
        data-testid="shape-{s.id}"
        onclick={() => {
          controller.setShape(s.id);
        }}
      >
        {s.label}
      </button>
    {/each}
  {/if}
  {#if ui.tool === 'room' || ui.tool === 'wall'}
    <hr />
    <label title="Wall texture">
      Wall
      <TexturePicker
        {ui}
        {packs}
        kind="wall"
        label="Wall"
        value={ui.wallStyle}
        compact
        testid="wall-style"
        onchoose={chooseWall}
      />
    </label>
  {/if}
  {#if ui.tool === 'door' || ui.tool === 'window'}
    <hr />
    <label
      title="Door or window texture (pack doors: drag them from the asset browser onto a wall)"
    >
      {ui.tool === 'door' ? 'Door' : 'Window'}
      <TexturePicker
        {ui}
        {packs}
        kind="portal"
        label={ui.tool === 'door' ? 'Door' : 'Window'}
        value={ui.tool === 'door' ? ui.doorStyle : ui.windowStyle}
        compact
        testid="portal-style"
        onchoose={choosePortal}
      />
    </label>
  {/if}
  {#if ui.tool === 'floor'}
    <hr />
    <label title="Floor texture (built-in, pack tilesets and patterns)">
      Floor
      <TexturePicker
        {ui}
        {packs}
        kind="pattern"
        label="Floor"
        value={ui.patternStyle}
        compact
        testid="pattern-style"
        onchoose={choosePattern}
      />
    </label>
    <label title="Erase painted floor instead of painting">
      <input type="checkbox" bind:checked={ui.floorErase} data-testid="floor-erase" />
      Erase
    </label>
  {/if}
  {#if ui.tool === 'water'}
    <label title="Cut islands out of the water instead of adding water">
      <input type="checkbox" bind:checked={ui.waterCut} data-testid="water-cut" />
      Cut island
    </label>
  {/if}
  {#if ui.tool === 'path'}
    <hr />
    <label title="Path texture (built-in or from your packs)">
      Path
      <TexturePicker
        {ui}
        {packs}
        kind="path"
        label="Path"
        value={ui.pathStyle}
        compact
        testid="path-style"
        onchoose={choosePath}
      />
    </label>
  {/if}
  {#if ui.tool === 'room'}
    <label title="Floor texture">
      Floor
      <TexturePicker
        {ui}
        {packs}
        kind="floor"
        label="Floor"
        value={ui.floorStyle}
        allowNone
        compact
        testid="floor-style"
        onchoose={chooseFloor}
      />
    </label>
    <label
      title="Pattern laid over each new room in its shape (e.g. a Forgotten Adventures floor); one undo step with the room"
    >
      Fill
      <TexturePicker
        {ui}
        {packs}
        kind="pattern"
        label="Fill"
        value={ui.roomFill}
        allowNone
        compact
        testid="room-fill"
        onchoose={chooseFill}
      />
    </label>
  {/if}
</div>

<style>
  .toolbar {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 4;
    display: flex;
    flex-direction: column;
    /* Scrolls inside the map area in small windows instead of making the page longer. */
    max-height: calc(100% - 16px);
    overflow-y: auto;
    box-sizing: border-box;
    gap: 4px;
    padding: 6px;
    background: #12151bdd;
    border: 1px solid #2c323d;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px system-ui,
      sans-serif;
  }
  button {
    width: 34px;
    height: 30px;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    font-size: 16px;
    cursor: pointer;
  }
  button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
  hr {
    width: 100%;
    border: none;
    border-top: 1px solid #2c323d;
    margin: 2px 0;
  }
  label {
    display: grid;
    gap: 2px;
    width: 34px;
    font-size: 10px;
    color: #9aa3b2;
  }
</style>
