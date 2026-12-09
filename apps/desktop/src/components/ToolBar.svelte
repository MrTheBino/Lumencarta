<script lang="ts">
  import { BUILTIN_TEXTURES, type TextureRef } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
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

  interface Style {
    key: string;
    ref: TextureRef;
    title: string;
  }
  const keyOf = (ref: TextureRef | null) =>
    ref === null ? 'none' : 'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;

  const styles = $derived.by(() => {
    const walls: Style[] = [];
    const floors: Style[] = [];
    for (const t of BUILTIN_TEXTURES) {
      const style = { key: keyOf({ builtin: t.id }), ref: { builtin: t.id }, title: t.title };
      if (t.kind === 'wall') walls.push(style);
      else if (t.kind === 'floor') floors.push(style);
    }
    for (const s of ui.packStatuses) {
      if (s.status !== 'loaded') continue;
      const { id, name } = s.pack.info;
      for (const w of s.pack.walls) {
        const ref = { pack: id, path: w.texture };
        walls.push({
          key: keyOf(ref),
          ref,
          title: `${w.texture.split('/').pop() ?? w.texture} (${name})`,
        });
      }
      for (const t of s.pack.tilesets) {
        const ref = { pack: id, path: t.texture };
        floors.push({
          key: keyOf(ref),
          ref,
          // pack tilesets may have an empty name: fall back to the file name
          title: `${t.name !== '' ? t.name : (t.texture.split('/').pop() ?? t.texture)} (${name})`,
        });
      }
    }
    return { walls, floors };
  });

  const patternStyles = $derived.by((): Style[] => [
    ...styles.floors,
    ...ui.catalog
      .searchAll({ kinds: ['patterns'] })
      .slice(0, 400)
      .map((e) => ({
        key: keyOf({ pack: e.packId, path: e.path }),
        ref: { pack: e.packId, path: e.path },
        title: `${e.name} (${e.packId})`,
      })),
  ]);

  const pathStyles = $derived.by((): Style[] => [
    ...BUILTIN_TEXTURES.filter((t) => t.kind === 'path').map((t) => ({
      key: keyOf({ builtin: t.id }),
      ref: { builtin: t.id },
      title: t.title,
    })),
    ...ui.catalog.searchAll({ kinds: ['paths'] }).map((e) => ({
      key: keyOf({ pack: e.packId, path: e.path }),
      ref: { pack: e.packId, path: e.path },
      title: `${e.name} (${e.packId})`,
    })),
  ]);

  function chooseWall(key: string): void {
    const style = styles.walls.find((s) => s.key === key);
    if (style) ui.wallStyle = style.ref;
  }
  function chooseFloor(key: string): void {
    ui.floorStyle =
      key === 'none' ? null : (styles.floors.find((s) => s.key === key)?.ref ?? ui.floorStyle);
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
      <select
        value={keyOf(ui.wallStyle)}
        onchange={(e) => {
          chooseWall(e.currentTarget.value);
        }}
        data-testid="wall-style"
      >
        {#each styles.walls as s (s.key)}<option value={s.key}>{s.title}</option>{/each}
      </select>
    </label>
  {/if}
  {#if ui.tool === 'door' || ui.tool === 'window'}
    <hr />
    <label
      title="Door or window texture (pack doors: drag them from the asset browser onto a wall)"
    >
      {ui.tool === 'door' ? 'Door' : 'Window'}
      <select
        data-testid="portal-style"
        value={ui.tool === 'door' ? keyOf(ui.doorStyle) : keyOf(ui.windowStyle)}
        onchange={(e) => {
          const ref = { builtin: e.currentTarget.value.slice(2) };
          if (ui.tool === 'door') ui.doorStyle = ref;
          else ui.windowStyle = ref;
        }}
      >
        {#each BUILTIN_TEXTURES.filter((t) => t.kind === 'portal') as t (t.id)}
          <option value={keyOf({ builtin: t.id })}>{t.title}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if ui.tool === 'floor'}
    <hr />
    <label title="Floor texture (built-in, pack tilesets and patterns)">
      Floor
      <select
        data-testid="pattern-style"
        value={keyOf(ui.patternStyle)}
        onchange={(e) => {
          const choice = patternStyles.find((s) => s.key === e.currentTarget.value);
          if (choice) ui.patternStyle = choice.ref;
        }}
      >
        {#each patternStyles as s (s.key)}<option value={s.key}>{s.title}</option>{/each}
      </select>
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
      <select
        data-testid="path-style"
        value={keyOf(ui.pathStyle)}
        onchange={(e) => {
          const choice = pathStyles.find((s) => s.key === e.currentTarget.value);
          if (!choice) return;
          ui.pathStyle = choice.ref;
          // With a path selected, the texture applies to it (one undo step).
          if (ui.selectedPath) controller.updateSelectedPath({ texture: choice.ref });
        }}
      >
        {#each pathStyles as s (s.key)}<option value={s.key}>{s.title}</option>{/each}
      </select>
    </label>
  {/if}
  {#if ui.tool === 'room'}
    <label title="Floor texture">
      Floor
      <select
        value={keyOf(ui.floorStyle)}
        onchange={(e) => {
          chooseFloor(e.currentTarget.value);
        }}
        data-testid="floor-style"
      >
        <option value="none">No floor</option>
        {#each styles.floors as s (s.key)}<option value={s.key}>{s.title}</option>{/each}
      </select>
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
  select {
    width: 34px;
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    font-size: 11px;
  }
</style>
