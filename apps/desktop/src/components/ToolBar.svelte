<script lang="ts">
  import type { TextureRef } from '@lumencarta/core';
  import { resolveActiveLayer, type EditorController } from '../editor/controller';
  import { keysOf } from '../editor/shortcuts';
  import TexturePicker from './TexturePicker.svelte';
  import type { ShapeKind, ToolKind } from '../editor/tools';
  import type { ColorSlot, EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  /** `icon`: an outline on a 16 × 16 grid, for what no character of the UI fonts shows. */
  const tools: { id: ToolKind; label: string; title: string; icon?: string }[] = [
    { id: 'navigate', label: '✥', title: 'Navigate: drag to pan' },
    {
      id: 'select',
      label: '⬚',
      title:
        'Select: click any element to change it (panel); drag to move; Shift+click adds objects; Delete, X mirror, [ ] order, Ctrl+D duplicate',
    },
    {
      id: 'pick',
      label: 'Picker',
      icon: 'M9 4l3 3M2 14v-3l7-7M2 14h3l7-7M10 3l1-1a2.1 2.1 0 0 1 3 3l-1 1',
      title:
        'Picker: click an element to go on with its look and tool; a picked object is placed with every click until Escape',
    },
    { id: 'room', label: '▣', title: 'Room: draw a room; overlapping rooms merge' },
    { id: 'subtract', label: '⊟', title: 'Cut: cut a shape out of rooms' },
    {
      id: 'wall',
      label: '╱',
      title: 'Wall: click points, Enter for an open wall, click the first point to close',
    },
    { id: 'door', label: '⊓', title: 'Door: click on a wall (also curved walls)' },
    { id: 'window', label: '▯', title: 'Window: click on a wall' },
    {
      id: 'move',
      label: '⇲',
      title: 'Move: drag a room or wall; its doors move with it',
    },
    {
      id: 'path',
      label: '〰',
      title:
        'Path: click points of a smooth road or river; Enter ends it, clicking the first point closes it',
    },
    {
      id: 'floor',
      label: '▦',
      title:
        'Floor: paint floor without walls (shapes like rooms); same floor merges. "Erase" cuts floor away',
    },
    {
      id: 'water',
      label: '≈',
      title:
        'Water: draw a lake (shapes like rooms); touching water merges. "Cut island" cuts instead',
    },
    {
      id: 'scatter',
      label: '⁘',
      title:
        'Scatter: paint objects chosen in the browser (click; Ctrl+click adds) – one stroke = one undo step',
    },
    {
      id: 'light',
      label: '☀',
      title: 'Light: click to place a light, drag to set its range (light shows in the map)',
    },
    {
      id: 'mood',
      label: '◐',
      title:
        'Mood brush: paint gloom, grime, blood or a lit patch with a soft brush (one stroke = one undo step)',
    },
    {
      id: 'terrain',
      label: '◍',
      title: 'Terrain: paint terrain textures with a soft brush (one stroke = one undo step)',
    },
    {
      id: 'opening',
      label: '◌',
      title:
        'Opening: cut a hole into this floor (shapes like rooms) – a gallery or a stairwell; the floor below shows there. "Close" fills it again',
    },
    {
      id: 'connection',
      label: '☰',
      title: 'Stairs: drag a rectangle for stairs, a ladder or a trapdoor to another floor',
    },
    {
      id: 'roof',
      label: '⌂',
      title:
        'Roof: draw the outline of a building (shapes like rooms); hip roofs fit any outline, gable roofs need a rectangle',
    },
    {
      id: 'text',
      label: 'T',
      title: 'Text: type a place name, a room number or a note, then click on the map',
    },
  ];
  const roofStyles = $derived(ui.tool === 'roof' ? controller.roofStyleChoices() : []);
  const roofStyleKey = $derived(JSON.stringify(ui.roofStyle));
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
  const connectionTypes: { id: 'stairs' | 'ladder' | 'trapdoor'; label: string; title: string }[] =
    [
      { id: 'stairs', label: '☰', title: 'Stairs' },
      { id: 'ladder', label: '╫', title: 'Ladder' },
      { id: 'trapdoor', label: '⊡', title: 'Trapdoor' },
    ];
  /** Names of the floors above and below the active one (the connection tool leads there). */
  const floorAround = $derived.by(() => {
    const map = ui.map;
    if (!map) return { up: undefined, down: undefined };
    const floorId = resolveActiveLayer(map, ui.activeLayerId)?.floorId;
    const at = map.floors.findIndex((f) => f.id === floorId);
    return { up: map.floors[at + 1]?.name, down: at > 0 ? map.floors[at - 1]?.name : undefined };
  });
  /** The direction the tool uses now: the chosen one, or the other when that floor is missing. */
  const target = $derived(
    ui.connectionDirection === 'up'
      ? floorAround.up
        ? 'up'
        : floorAround.down
          ? 'down'
          : null
      : floorAround.down
        ? 'down'
        : floorAround.up
          ? 'up'
          : null,
  );

  /** The picked colours new elements of the tool take (phase 17). */
  const COLOR_SLOTS: Partial<Record<ToolKind, readonly ColorSlot[]>> = {
    room: ['wall', 'floor'],
    wall: ['wall'],
    door: ['door'],
    window: ['window'],
    floor: ['pattern'],
    path: ['path'],
  };
  const picked = $derived(
    (COLOR_SLOTS[ui.tool] ?? []).some((slot) => ui.newColors[slot] !== undefined) ||
      (ui.tool === 'floor' && ui.patternEdge !== null),
  );
  function dropColors(slots: readonly ColorSlot[]): void {
    ui.newColors = Object.fromEntries(
      Object.entries(ui.newColors).filter(([slot]) => !slots.includes(slot as ColorSlot)),
    );
    if (slots.includes('pattern')) ui.patternEdge = null;
  }

  function chooseWall(ref: TextureRef | null): void {
    if (!ref) return;
    ui.wallStyle = ref;
    dropColors(['wall']);
  }
  function choosePortal(ref: TextureRef | null): void {
    if (!ref) return;
    if (ui.tool === 'door') ui.doorStyle = ref;
    else ui.windowStyle = ref;
    dropColors([ui.tool === 'door' ? 'door' : 'window']);
  }
  function choosePattern(ref: TextureRef | null): void {
    if (!ref) return;
    ui.patternStyle = ref;
    dropColors(['pattern']);
  }
  function choosePath(ref: TextureRef | null): void {
    if (!ref) return;
    ui.pathStyle = ref;
    dropColors(['path']);
    // With a path selected, the texture applies to it (one undo step).
    if (ui.selectedPath) controller.updateSelectedPath({ texture: ref });
  }
  function chooseFloor(ref: TextureRef | null): void {
    ui.floorStyle = ref;
    dropColors(['floor']);
  }
  function chooseConnection(ref: TextureRef | null): void {
    ui.connectionTexture = ref;
  }
  function chooseFill(ref: TextureRef | null): void {
    ui.roomFill = ref;
  }
</script>

<div class="toolbar" data-testid="toolbar">
  {#each tools as t (t.id)}
    <button
      class:active={ui.tool === t.id}
      title="{t.title} ({keysOf(`tool.${t.id}`)})"
      data-testid="tool-{t.id}"
      onclick={() => {
        controller.setTool(t.id);
      }}
    >
      {#if t.icon}
        <svg viewBox="0 0 16 16" width="16" height="16" role="img" aria-label={t.label}>
          <path d={t.icon} />
        </svg>
      {:else}
        {t.label}
      {/if}
    </button>
  {/each}
  {#if ui.tool === 'room' || ui.tool === 'subtract' || ui.tool === 'water' || ui.tool === 'floor' || ui.tool === 'opening' || ui.tool === 'roof'}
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
  {#if picked}
    <hr />
    <button
      class="wide"
      title="New elements take the colours and edge of the picked one. Click to draw with the plain texture"
      onclick={() => {
        dropColors(COLOR_SLOTS[ui.tool] ?? []);
      }}
      data-testid="drop-colors"
    >
      Picked colours ×
    </button>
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
  {#if ui.tool === 'roof'}
    <hr />
    <select
      title="Hip roofs slope up from every side and fit any outline; gable roofs have two slopes and need a rectangle"
      value={ui.roofForm}
      onchange={(e) => {
        ui.roofForm = e.currentTarget.value as 'hip' | 'gable';
      }}
      data-testid="roof-form"
    >
      <option value="hip">Hip roof</option>
      <option value="gable">Gable roof</option>
    </select>
    <select
      title="Roof style: built-in or from a loaded pack (a folder with tiles, edge, ridge and hip)"
      value={roofStyleKey}
      onchange={(e) => {
        const chosen = roofStyles.find((r) => JSON.stringify(r.style) === e.currentTarget.value);
        if (chosen) ui.roofStyle = chosen.style;
      }}
      data-testid="roof-style"
    >
      {#each roofStyles as r (JSON.stringify(r.style))}
        <option value={JSON.stringify(r.style)}>{r.title}</option>
      {/each}
    </select>
    <label title="Slope of new roofs in degrees">
      Pitch
      <input
        type="number"
        min="15"
        max="60"
        step="5"
        bind:value={ui.roofPitch}
        data-testid="roof-pitch"
      />°
    </label>
  {/if}
  {#if ui.tool === 'roof' || ui.tool === 'select'}
    <label title="Show roofs in full, or only their outlines so the inside stays editable">
      <input
        type="checkbox"
        checked={ui.showRoofs}
        onchange={() => {
          controller.toggleRoofs();
        }}
        data-testid="show-roofs"
      />
      Roofs
    </label>
  {/if}
  {#if ui.tool === 'opening'}
    <label title="Close openings again instead of cutting them">
      <input type="checkbox" bind:checked={ui.openingClose} data-testid="opening-close" />
      Close
    </label>
  {/if}
  {#if ui.tool === 'connection'}
    <hr />
    {#each connectionTypes as c (c.id)}
      <button
        class:active={ui.connectionType === c.id}
        title={c.title}
        data-testid="connection-{c.id}"
        onclick={() => (ui.connectionType = c.id)}
      >
        {c.label}
      </button>
    {/each}
    <hr />
    <button
      class:active={target === 'up'}
      disabled={!floorAround.up}
      title={floorAround.up ? `Leads up to "${floorAround.up}"` : 'No floor above'}
      data-testid="connection-up"
      onclick={() => (ui.connectionDirection = 'up')}
    >
      ▲
    </button>
    <button
      class:active={target === 'down'}
      disabled={!floorAround.down}
      title={floorAround.down ? `Leads down to "${floorAround.down}"` : 'No floor below'}
      data-testid="connection-down"
      onclick={() => (ui.connectionDirection = 'down')}
    >
      ▼
    </button>
    <label title="A pack image for its look; none: Lumencarta's own look">
      Look
      <TexturePicker
        {ui}
        {packs}
        kind="connection"
        label="Look"
        value={ui.connectionTexture}
        allowNone
        compact
        testid="connection-texture"
        onchoose={chooseConnection}
      />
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
    <label
      title="Doors where the new room meets a room stay, in a piece of wall across the opening (a corridor from door to door). Off: the seam is open"
    >
      <input type="checkbox" bind:checked={ui.keepDoors} data-testid="keep-doors" />
      Keep doors
    </label>
  {/if}
</div>

<style>
  svg {
    display: block;
    margin: auto;
  }
  svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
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
      12px 'Lumencarta Sans',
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
  button:disabled {
    opacity: 0.35;
    cursor: default;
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
