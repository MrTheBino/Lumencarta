<script lang="ts">
  import type { EditorUiState } from '../editor/ui-state.svelte';

  let { ui }: { ui: EditorUiState } = $props();
</script>

<div class="panel" data-testid="scatter-panel">
  <h2>Scatter</h2>
  {#if ui.scatterSet.length === 0}
    <p class="hint">Click assets in the browser to choose them (Ctrl+click adds more).</p>
  {:else}
    <ul>
      {#each ui.scatterSet as a (`${a.pack}/${a.path}`)}
        <li>
          <span>{a.name}</span>
          <button
            aria-label="Remove {a.name}"
            onclick={() => (ui.scatterSet = ui.scatterSet.filter((x) => x !== a))}
          >
            ×
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <label>
    Brush {ui.scatterSize.toFixed(1)} cells
    <input type="range" min="0.5" max="12" step="0.5" bind:value={ui.scatterSize} />
  </label>
  <label>
    Density {ui.scatterDensity.toFixed(2)} per cell
    <input type="range" min="0.05" max="6" step="0.05" bind:value={ui.scatterDensity} />
  </label>
  <label>
    Spacing {ui.scatterSpacing.toFixed(2)} cells
    <input type="range" min="0" max="2" step="0.05" bind:value={ui.scatterSpacing} />
  </label>
  <label>
    Rotation {ui.scatterRotation[0]}–{ui.scatterRotation[1]}°
    <span class="pair">
      <input type="range" min="0" max="360" step="5" bind:value={ui.scatterRotation[0]} />
      <input type="range" min="0" max="360" step="5" bind:value={ui.scatterRotation[1]} />
    </span>
  </label>
  <label>
    Scale {ui.scatterScale[0].toFixed(2)}–{ui.scatterScale[1].toFixed(2)}
    <span class="pair">
      <input type="range" min="0.2" max="3" step="0.05" bind:value={ui.scatterScale[0]} />
      <input type="range" min="0.2" max="3" step="0.05" bind:value={ui.scatterScale[1]} />
    </span>
  </label>
  <label class="check">
    <input type="checkbox" bind:checked={ui.scatterMirror} /> Mirror some at random
  </label>
  <h3>Keep off</h3>
  <label class="check" title="Inside a room only its walls are kept free">
    <input type="checkbox" bind:checked={ui.scatterOffGround} data-testid="scatter-off-ground" /> Paths,
    water and buildings
  </label>
  <label class="check">
    <input type="checkbox" bind:checked={ui.scatterOffObjects} data-testid="scatter-off-objects" /> Objects
  </label>
  {#if ui.scatterOffGround || ui.scatterOffObjects}
    <label>
      Distance {ui.scatterDistance.toFixed(2)} cells
      <input
        type="range"
        min="0"
        max="3"
        step="0.05"
        bind:value={ui.scatterDistance}
        data-testid="scatter-distance"
      />
    </label>
  {/if}
</div>

<style>
  .panel {
    position: absolute;
    top: 8px;
    left: 60px;
    z-index: 4;
    display: grid;
    gap: 6px;
    width: 220px;
    padding: 8px 10px;
    background: #12151bdd;
    border: 1px solid #2c323d;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
  }
  h2 {
    margin: 0;
    font-size: 13px;
  }
  h3 {
    margin: 4px 0 0;
    font-size: 12px;
  }
  .hint {
    margin: 0;
    color: #9aa3b2;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    max-height: 120px;
    overflow: auto;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 4px;
  }
  li span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li button {
    background: none;
    border: none;
    color: #9aa3b2;
    cursor: pointer;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input[type='range'] {
    min-width: 0;
    width: 100%;
    margin: 2px 0;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
  }
</style>
