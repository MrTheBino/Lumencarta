<script lang="ts">
  import { choosePicture } from '../editor/pictures';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const floor = $derived(
    ui.map?.floors.find((f) => f.layers.some((l) => l.id === ui.activeLayerId)) ??
      ui.map?.floors[0],
  );
  const tracing = $derived(floor?.tracing);
  const fileName = $derived(tracing?.path.split(/[\\/]/).at(-1) ?? '');
  const pick = $derived(ui.tracingPick);
  /** Cells between the two clicked points; starts with what they span now, rounded. */
  let cells = $state(1);
  $effect(() => {
    if (pick?.mode !== 'fit' || !pick.first || !pick.second) return;
    const d = Math.hypot(pick.second.x - pick.first.x, pick.second.y - pick.first.y);
    cells = Math.max(1, Math.round(d));
  });

  async function choose(): Promise<void> {
    const path = await choosePicture();
    if (path !== null) controller.chooseTracing(path);
  }

  function close(): void {
    controller.pickTracing(null);
    ui.tracingOpen = false;
  }
</script>

<div class="panel" data-testid="tracing-panel">
  <h2>Tracing image</h2>
  {#if (ui.map?.floors.length ?? 0) > 1}<p class="hint">Floor: {floor?.name}</p>{/if}
  {#if tracing}
    <div class="file">
      <span title={tracing.path} data-testid="tracing-file">{fileName}</span>
      <button onclick={() => void choose()}>Change…</button>
    </div>
    {#if ui.tracingMissing === tracing.path}
      <p class="problem" data-testid="tracing-missing">
        The file cannot be read: {tracing.path}. Choose it again, or put it back.
      </p>
    {/if}
    <label class="check">
      <input
        type="checkbox"
        checked={tracing.visible}
        onchange={(e) => {
          controller.setTracing({ visible: e.currentTarget.checked });
        }}
        data-testid="tracing-visible"
      /> Show
    </label>
    <label>
      Opacity {Math.round(tracing.opacity * 100)} %
      <input
        type="range"
        min="0.05"
        max="1"
        step="0.05"
        value={tracing.opacity}
        onchange={(e) => {
          controller.setTracing({ opacity: Number(e.currentTarget.value) });
        }}
        data-testid="tracing-opacity"
      />
    </label>
    <div class="pair" role="radiogroup" aria-label="Place of the picture">
      {#each [['under', 'Under the map'], ['over', 'Over the map']] as const as [place, label] (place)}
        <button
          class:active={tracing.place === place}
          role="radio"
          aria-checked={tracing.place === place}
          onclick={() => {
            controller.setTracing({ place });
          }}
          data-testid="tracing-{place}"
        >
          {label}
        </button>
      {/each}
    </div>
    <h3>Fit to the grid</h3>
    {#if pick?.mode === 'fit'}
      {#if pick.first && pick.second}
        <form
          class="fit"
          onsubmit={(e) => {
            e.preventDefault();
            controller.fitTracing(cells);
          }}
        >
          <label>
            Grid cells between the two points
            <input
              type="number"
              min="0.5"
              max="500"
              step="any"
              required
              bind:value={cells}
              data-testid="tracing-cells"
            />
          </label>
          <button type="submit" data-testid="tracing-apply">Apply</button>
        </form>
      {:else}
        <p class="hint" data-testid="tracing-hint">
          {pick.first
            ? 'Now click the second point: another grid corner in the same row or column, far away.'
            : 'Click a grid corner in the picture.'}
        </p>
      {/if}
    {:else if pick}
      <p class="hint" data-testid="tracing-hint">
        Click a grid corner in the picture. The picture moves so that it lies on the nearest grid
        corner of the map.
      </p>
    {/if}
    <div class="pair">
      <button
        class:active={pick?.mode === 'fit'}
        onclick={() => {
          controller.pickTracing(pick?.mode === 'fit' ? null : 'fit');
        }}
        data-testid="tracing-fit"
      >
        1. Size…
      </button>
      <button
        class:active={pick?.mode === 'corner'}
        onclick={() => {
          controller.pickTracing(pick?.mode === 'corner' ? null : 'corner');
        }}
        data-testid="tracing-corner"
      >
        2. Position…
      </button>
    </div>
    <div class="actions">
      <button
        onclick={() => {
          controller.setTracing({ path: null });
        }}
        data-testid="tracing-remove"
      >
        Remove
      </button>
      <button onclick={close}>Close</button>
    </div>
  {:else}
    <p class="hint">
      A picture to draw this floor after, for example the map of an adventure. It is not part of the
      map image.
    </p>
    <div class="actions">
      <button onclick={() => void choose()} data-testid="tracing-choose">Choose a picture…</button>
      <button onclick={close}>Close</button>
    </div>
  {/if}
</div>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    width: 260px;
    padding: 12px;
    background: #1a1e26;
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  h3 {
    margin: 4px 0 0;
    font-size: 12px;
    color: #9aa3b2;
  }
  .hint,
  .problem {
    margin: 0;
    color: #9aa3b2;
    overflow-wrap: anywhere;
  }
  .problem {
    color: #f0c46a;
  }
  .file {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .file span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  label,
  .fit {
    display: grid;
    gap: 4px;
    color: #9aa3b2;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  input[type='number'] {
    background: #12151b;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  button {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 9px;
    font: inherit;
    cursor: pointer;
  }
  button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
</style>
