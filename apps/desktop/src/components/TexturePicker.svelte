<script lang="ts">
  import type { TextureRef } from '@lumencarta/core';
  import type { PackService } from '../editor/packs';
  import {
    filterOptions,
    groupOptions,
    textureKey,
    textureOptions,
    textureTitle,
    type TextureKind,
    type TextureOption,
  } from '../editor/texture-options';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import TextureThumb from './TextureThumb.svelte';

  interface Props {
    ui: EditorUiState;
    packs: PackService;
    kind: TextureKind;
    value: TextureRef | null;
    /** What is chosen, e.g. "Wall" (button label and window title). */
    label: string;
    /** Offers "No floor" (rooms without floor). */
    allowNone?: boolean;
    /** Narrow button with a small preview (tool bar) instead of preview and name (panels). */
    compact?: boolean;
    testid: string;
    onchoose: (ref: TextureRef | null) => void;
  }
  let {
    ui,
    packs,
    kind,
    value,
    label,
    allowNone = false,
    compact = false,
    testid,
    onchoose,
  }: Props = $props();

  /** At most this many previews at once; the search narrows the rest. */
  const SHOWN = 240;

  let open = $state(false);
  let text = $state('');
  let group = $state<string | null>(null);
  let button = $state<HTMLButtonElement>();
  let windowEl = $state<HTMLDivElement>();
  let position = $state({ left: 0, top: 0 });

  const strip = $derived(kind === 'wall');
  const options = $derived(open ? textureOptions(kind, ui) : []);
  const groups = $derived([...new Set(options.map((o) => o.group))]);
  const matching = $derived(filterOptions(options, text, group));
  const shown = $derived(groupOptions(matching.slice(0, SHOWN)));
  const recent = $derived.by((): TextureOption[] => {
    const byKey = new Map(options.map((o) => [o.key, o]));
    return (ui.recentTextures[kind] ?? []).flatMap((r) => {
      const o = byKey.get(textureKey(r));
      return o ? [o] : [];
    });
  });
  const current = $derived(textureKey(value));

  function toggle(): void {
    if (open) {
      open = false;
      return;
    }
    const rect = button?.getBoundingClientRect();
    if (rect) {
      // Next to the button (the tool bar or the panel), inside the window.
      const width = 380;
      const height = 480;
      const right = rect.right + 8 + width <= window.innerWidth;
      position = {
        left: right ? rect.right + 8 : Math.max(8, rect.left - width - 8),
        top: Math.max(8, Math.min(rect.top, window.innerHeight - height - 8)),
      };
    }
    text = '';
    group = null;
    open = true;
  }

  function choose(ref: TextureRef | null): void {
    if (ref) ui.rememberTexture(kind, ref);
    open = false;
    onchoose(ref);
  }

  $effect(() => {
    if (!open) return;
    const outside = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (target && !windowEl?.contains(target) && !button?.contains(target)) open = false;
    };
    // Escape closes the window only; the editor must not also react (e.g. change the tool).
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      open = false;
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  });
</script>

<button
  bind:this={button}
  class="current"
  class:compact
  class:open
  title="{label}: {value ? textureTitle(value) : 'none'} – click to choose"
  onclick={toggle}
  data-testid={testid}
>
  <TextureThumb {packs} texture={value} {strip} size={compact ? 22 : 30} />
  {#if !compact}<span class="name">{value ? textureTitle(value) : 'None'}</span>{/if}
</button>

{#if open}
  <div
    bind:this={windowEl}
    class="picker"
    style:left="{position.left}px"
    style:top="{position.top}px"
    role="dialog"
    aria-label="Choose {label}"
    data-testid="texture-picker"
  >
    <header>
      <strong>{label}</strong>
      <button class="close" onclick={() => (open = false)} aria-label="Close">×</button>
    </header>
    <div class="filters">
      <!-- svelte-ignore a11y_autofocus -->
      <input placeholder="Search…" bind:value={text} autofocus data-testid="texture-search" />
      <select
        value={group ?? ''}
        onchange={(e) => {
          group = e.currentTarget.value === '' ? null : e.currentTarget.value;
        }}
        data-testid="texture-group"
      >
        <option value="">All packs</option>
        {#each groups as g (g)}<option value={g}>{g}</option>{/each}
      </select>
    </div>
    <div class="list">
      {#if recent.length > 0 && text === '' && group === null}
        <h3>Recently used</h3>
        <div class="grid" class:strips={strip} data-testid="texture-recent">
          {#each recent as o (o.key)}
            <button
              class="tile"
              class:chosen={o.key === current}
              title="{o.title} ({o.group})"
              onclick={() => {
                choose(o.ref);
              }}
            >
              <TextureThumb {packs} texture={o.ref} {strip} />
              <span>{o.title}</span>
            </button>
          {/each}
        </div>
      {/if}
      {#if allowNone && text === ''}
        <button
          class="tile none"
          class:chosen={value === null}
          onclick={() => {
            choose(null);
          }}
          data-testid="texture-none"
        >
          No {label.toLowerCase()}
        </button>
      {/if}
      {#each shown as g (g.group)}
        <h3>{g.group}</h3>
        <div class="grid" class:strips={strip}>
          {#each g.options as o (o.key)}
            <button
              class="tile"
              class:chosen={o.key === current}
              title="{o.title} ({o.group})"
              onclick={() => {
                choose(o.ref);
              }}
              data-testid="texture-option"
              data-key={o.key}
            >
              <TextureThumb {packs} texture={o.ref} {strip} />
              <span>{o.title}</span>
            </button>
          {/each}
        </div>
      {/each}
      {#if matching.length > SHOWN}
        <p class="more">
          {matching.length - SHOWN} more – type in the search to narrow them down.
        </p>
      {:else if matching.length === 0}
        <p class="more">No texture matches.</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .current {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 3px;
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .current.compact {
    width: 34px;
    justify-content: center;
    padding: 3px 0;
  }
  .current.open {
    border-color: #d9a441;
  }
  .current .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .picker {
    /* Its own visibility: it lives in the tool bar, which map screenshots hide. */
    visibility: visible;
    position: fixed;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: 380px;
    height: 480px;
    box-sizing: border-box;
    padding: 10px;
    gap: 8px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    box-shadow: 0 8px 24px #000a;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .close {
    background: none;
    border: none;
    color: inherit;
    font-size: 16px;
    cursor: pointer;
  }
  .filters {
    display: flex;
    gap: 6px;
  }
  /* Long pack names would make the list as wide as the longest and squeeze the search (UI-18). */
  .filters input {
    flex: 1;
    min-width: 8em;
  }
  .filters select {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 45%;
  }
  input,
  select {
    background: #11151c;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  .list {
    flex: 1;
    overflow-y: auto;
  }
  h3 {
    margin: 8px 0 4px;
    font-size: 11px;
    font-weight: 600;
    color: #8c95a4;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 6px;
  }
  .grid.strips {
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 4px;
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    min-width: 0;
  }
  .tile span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tile:hover {
    border-color: #6b7a90;
  }
  .tile.chosen {
    border-color: #d9a441;
  }
  .tile.none {
    width: 100%;
    padding: 6px;
  }
  .more {
    color: #8c95a4;
  }
</style>
