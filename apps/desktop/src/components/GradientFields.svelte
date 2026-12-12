<script lang="ts">
  import {
    BUILTIN_GRADIENTS,
    GRADIENT_LIMITS,
    gradientColor,
    sortedGradient,
    type Gradient,
    type GradientStop,
  } from '@lumencarta/core';
  import { savedGradients } from '../editor/gradients.svelte';

  interface Props {
    stops: Gradient;
    testid: string;
    /** A finished change: sent when a stop is let go, not while it moves. */
    onchange: (stops: GradientStop[]) => void;
  }
  let { stops, testid, onchange }: Props = $props();

  /** The stops while one is being dragged; null: as given. */
  let draft = $state<GradientStop[] | null>(null);
  let selected = $state(0);
  let name = $state('');
  let bar: HTMLDivElement;

  const shown = $derived(draft ?? [...stops]);
  const current = $derived(shown[Math.min(selected, shown.length - 1)]);
  const css = $derived(
    `linear-gradient(to right, ${sortedGradient(shown)
      .map((s) => `#${s.color} ${String(s.at * 100)}%`)
      .join(', ')})`,
  );
  const key = (g: Gradient) => g.map((s) => `${String(s.at)}${s.color}`).join();
  /** The list entry that is shown right now, if any. */
  const chosen = $derived.by(() => {
    const same = (g: { stops: Gradient }) => key(g.stops) === key(stops);
    const saved = savedGradients.list.find(same);
    if (saved) return `s:${saved.name}`;
    const own = BUILTIN_GRADIENTS.find(same);
    return own ? `b:${own.name}` : '';
  });

  /** Sends the stops; `keep` stays selected. */
  function commit(next: GradientStop[], keep: GradientStop | undefined): void {
    draft = null;
    const sorted = sortedGradient(next).map((s) => ({ at: s.at, color: s.color }));
    selected = Math.max(
      0,
      sorted.findIndex((s) => s.at === keep?.at),
    );
    onchange(sorted);
  }

  /** The nearest position to `at` no other stop has. */
  function free(at: number, others: readonly GradientStop[]): number {
    const taken = new Set(others.map((s) => Math.round(s.at * 100)));
    const wanted = Math.min(100, Math.max(0, Math.round(at * 100)));
    for (let d = 0; d <= 100; d++)
      for (const p of [wanted - d, wanted + d])
        if (p >= 0 && p <= 100 && !taken.has(p)) return p / 100;
    return at;
  }

  const atPointer = (e: PointerEvent): number => {
    const box = bar.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  };

  function moved(index: number, at: number): GradientStop[] {
    const others = shown.filter((_, i) => i !== index);
    return shown.map((s, i) => (i === index ? { ...s, at: free(at, others) } : { ...s }));
  }

  function grab(e: PointerEvent, index: number): void {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    selected = index;
    draft = shown.map((s) => ({ ...s }));
  }

  function drop(): void {
    if (draft) commit(draft, draft[selected]);
  }

  function add(e: PointerEvent): void {
    if (shown.length >= GRADIENT_LIMITS.maxStops) return;
    const at = free(atPointer(e), shown);
    const color = gradientColor(sortedGradient(shown), at)
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('');
    commit([...shown, { at, color }], { at, color });
  }

  function change(next: Partial<GradientStop>): void {
    if (!current) return;
    const others = shown.filter((s) => s !== current);
    const stop = { ...current, ...next };
    if (next.at !== undefined) stop.at = free(next.at, others);
    commit([...others, stop], stop);
  }

  function remove(): void {
    if (shown.length <= GRADIENT_LIMITS.minStops || !current) return;
    const others = shown.filter((s) => s !== current);
    commit(others, others[Math.max(0, selected - 1)]);
  }

  function keydown(e: KeyboardEvent, index: number): void {
    const step = e.key === 'ArrowLeft' ? -0.01 : e.key === 'ArrowRight' ? 0.01 : 0;
    if (step === 0 && e.key !== 'Delete') return;
    e.preventDefault();
    e.stopPropagation(); // the arrows and Delete belong to this stop, not to the map
    selected = index;
    if (e.key === 'Delete') remove();
    else change({ at: (shown[index]?.at ?? 0) + step });
  }

  function choose(value: string): void {
    const list = value.startsWith('s:') ? savedGradients.list : BUILTIN_GRADIENTS;
    const found = list.find((g) => g.name === value.slice(2));
    if (found) commit([...found.stops], found.stops[0]);
  }
</script>

<div class="gradient" data-testid={testid}>
  <select
    aria-label="Gradient"
    value={chosen}
    onchange={(e) => {
      choose(e.currentTarget.value);
    }}
    data-testid="{testid}-list"
  >
    {#if chosen === ''}<option value="" disabled>Own gradient</option>{/if}
    {#if savedGradients.list.length > 0}
      <optgroup label="Saved">
        {#each savedGradients.list as g (g.name)}<option value="s:{g.name}">{g.name}</option>{/each}
      </optgroup>
    {/if}
    <optgroup label="Built-in">
      {#each BUILTIN_GRADIENTS as g (g.name)}<option value="b:{g.name}">{g.name}</option>{/each}
    </optgroup>
  </select>
  <div
    class="bar"
    role="group"
    aria-label="Colours by brightness, from dark to bright"
    title="Click to add a colour"
    style:background={css}
    bind:this={bar}
    onpointerdown={add}
    data-testid="{testid}-bar"
  >
    {#each shown as stop, i (i)}
      <button
        class="stop"
        class:active={i === selected}
        role="slider"
        aria-label="Colour {i + 1}"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(stop.at * 100)}
        style:left="{stop.at * 100}%"
        style:background="#{stop.color}"
        onpointerdown={(e) => {
          grab(e, i);
        }}
        onpointermove={(e) => {
          if (draft && i === selected) draft = moved(i, atPointer(e));
        }}
        onpointerup={drop}
        onpointercancel={() => (draft = null)}
        onkeydown={(e) => {
          keydown(e, i);
        }}
        data-testid="{testid}-stop"
      ></button>
    {/each}
  </div>
  {#if current}
    <div class="row">
      <input
        type="color"
        aria-label="Colour of this point"
        value="#{current.color}"
        onchange={(e) => {
          change({ color: e.currentTarget.value.slice(1).toLowerCase() });
        }}
        data-testid="{testid}-color"
      />
      <label>
        at
        <input
          type="number"
          min="0"
          max="100"
          value={Math.round(current.at * 100)}
          onchange={(e) => {
            change({ at: Number(e.currentTarget.value) / 100 });
          }}
          data-testid="{testid}-at"
        /> %
      </label>
      <button
        class="small"
        disabled={shown.length <= GRADIENT_LIMITS.minStops}
        onclick={remove}
        data-testid="{testid}-remove"
      >
        Remove
      </button>
    </div>
  {/if}
  <details class="own">
    <summary>Save, import, export</summary>
    <form
      class="row"
      onsubmit={(e) => {
        e.preventDefault();
        void savedGradients.add(name, stops).then((ok) => {
          if (ok) name = '';
        });
      }}
    >
      <input
        type="text"
        placeholder="Name"
        maxlength="60"
        bind:value={name}
        data-testid="{testid}-name"
      />
      <button class="small" disabled={name.trim() === ''} data-testid="{testid}-save">Save</button>
    </form>
    <div class="row">
      {#if chosen.startsWith('s:')}
        <button
          class="small"
          onclick={() => void savedGradients.remove(chosen.slice(2))}
          data-testid="{testid}-delete"
        >
          Delete “{chosen.slice(2)}”
        </button>
      {/if}
      <button class="small" onclick={() => void savedGradients.importFile()}>Import…</button>
      <button
        class="small"
        disabled={savedGradients.list.length === 0}
        onclick={() => void savedGradients.exportFile()}
      >
        Export…
      </button>
    </div>
    {#if savedGradients.message}<p>{savedGradients.message}</p>{/if}
  </details>
</div>

<style>
  .gradient {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .bar {
    position: relative;
    height: 18px;
    margin: 2px 6px 8px;
    border: 1px solid #343b47;
    border-radius: 3px;
    cursor: copy;
    touch-action: none;
  }
  .stop {
    position: absolute;
    top: 8px;
    width: 12px;
    height: 16px;
    margin-left: -6px;
    padding: 0;
    border: 2px solid #d6dae2;
    border-radius: 3px;
    cursor: ew-resize;
    touch-action: none;
  }
  .stop.active {
    border-color: #f0c46a;
    z-index: 1;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  input[type='color'] {
    width: 36px;
    height: 24px;
    padding: 0;
    border: none;
    background: none;
  }
  input[type='number'] {
    width: 48px;
  }
  input[type='text'] {
    flex: 1 1 60px;
    min-width: 0;
  }
  select,
  input[type='number'],
  input[type='text'] {
    background: #1b2028;
    border: 1px solid #2c323d;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    padding: 2px 4px;
  }
  optgroup,
  option {
    background: #12151b;
    color: #d6dae2;
  }
  .small {
    padding: 2px 8px;
    background: #1b2028;
    border: 1px solid #2c323d;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .small:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .own {
    color: #9aa3b2;
  }
  .own .row {
    margin-top: 4px;
  }
  summary {
    cursor: pointer;
  }
  p {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
  }
</style>
