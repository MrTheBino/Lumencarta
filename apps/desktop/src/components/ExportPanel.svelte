<script lang="ts">
  import {
    DEFAULT_WEBP_QUALITY,
    isLightElement,
    isTextElement,
    type WebpQuality,
  } from '@lumencarta/core';
  import { exportImageSize } from '@lumencarta/render';
  import { AMBIENT_PRESETS } from '../editor/light-options';
  import {
    DEFAULT_MAX_SIDE,
    IMAGE_SIZES,
    PIXELS_PER_GRID,
    pixelsPerGridFor,
  } from '../editor/export-size';
  import { untrack } from 'svelte';
  import type { EditorController } from '../editor/controller';
  import type { ExportFormat } from '../editor/exporting';
  import type { EditorUiState } from '../editor/ui-state.svelte';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  /** WebP's format limit, and a size above which PNG files get unwieldy. */
  const WEBP_MAX = 16383;
  const LARGE = 16384;

  let format = $state<ExportFormat | 'lcscene'>('dd2vtt');
  const scene = $derived(format === 'lcscene');
  // Start values only: the panel keeps the user's choices while it is open.
  /** Longest side of the image (UI-20), or 'own': the pixels per grid cell as typed. */
  let maxSide = $state<number | 'own'>(DEFAULT_MAX_SIDE);
  let pixelsPerGrid = $state(
    untrack(() => (ui.map ? pixelsPerGridFor(ui.map, DEFAULT_MAX_SIDE) : 256)),
  );

  function chooseSize(value: string): void {
    maxSide = value === 'own' ? 'own' : Number(value);
    if (maxSide !== 'own' && ui.map) pixelsPerGrid = pixelsPerGridFor(ui.map, maxSide);
  }
  let grid = $state(false);
  let floorId = $state(untrack(() => ui.map?.floors[0]?.id ?? ''));
  /** Every floor to a file of its own, instead of a floor's ID. */
  const EACH = 'each';
  /** A Foundry scene: every floor as a level, each as its own scene, or one floor's ID. */
  let sceneFloors = $state('all');
  const several = $derived((ui.map?.floors.length ?? 0) > 1);
  const each = $derived(several && (scene ? sceneFloors : floorId) === EACH);
  /** Light in the image: as the map has it, without, or with a day or night ambient light. */
  let light = $state<'map' | 'none' | (typeof AMBIENT_PRESETS)[number]['id']>('map');
  const hasLight = $derived(
    ui.map !== null &&
      ui.map.lighting.baked &&
      (ui.map.lighting.ambient !== 'ffffff' ||
        ui.map.floors.some((f) => f.layers.some((l) => l.elements.some(isLightElement)))),
  );

  /** Roofs (ADR-0024): off by default, players need to see inside (Q-114). */
  let roofs = $state(false);
  const hasRoofs = $derived(
    ui.map?.floors.some((f) => f.layers.some((l) => l.elements.some((e) => e.kind === 'roof'))) ??
      false,
  );

  /** The tracing image (ADR-0028): off every time, so no bought picture goes out by accident. */
  let tracing = $state(false);
  const hasTracing = $derived(
    (each
      ? ui.map?.floors.some((f) => f.tracing !== undefined)
      : (ui.map?.floors.find((f) => f.id === floorId) ?? ui.map?.floors[0])?.tracing !==
        undefined) === true,
  );

  /** Texts for the game master (ADR-0029): off every time, so no secret goes out by accident. */
  let gmTexts = $state(false);
  const gmCount = $derived.by(() => {
    const floors = ui.map?.floors ?? [];
    const one = scene ? sceneFloors : floorId;
    const exported = each || (scene && one === 'all') ? floors : floors.filter((f) => f.id === one);
    return exported
      .flatMap((f) => f.layers.filter((l) => l.visible))
      .flatMap((l) => l.elements.filter(isTextElement))
      .filter((t) => t.audience === 'gm').length;
  });

  const size = $derived(
    ui.map && pixelsPerGrid > 0 ? exportImageSize(ui.map, pixelsPerGrid) : { width: 0, height: 0 },
  );
  const tooLarge = $derived(format === 'webp' && (size.width > WEBP_MAX || size.height > WEBP_MAX));
  const running = $derived(ui.exportProgress !== null);

  /** How strongly WebP images are compressed (Q-175): starts as in the last export. */
  const lastQuality = untrack(() => ui.settings.webpQuality);
  let lossless = $state(lastQuality === 'lossless');
  let quality = $state(lastQuality === 'lossless' ? DEFAULT_WEBP_QUALITY : lastQuality);
  const compressed = $derived(format === 'webp' || scene);
  const webpQuality = $derived<WebpQuality>(lossless ? 'lossless' : quality);

  /** The export worked: close the panel, and start with the same quality the next time. */
  async function finished(): Promise<void> {
    ui.exportOpen = false;
    if (compressed && webpQuality !== ui.settings.webpQuality)
      await controller.saveSettings({ ...ui.settings, webpQuality });
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const image = {
      pixelsPerGrid,
      grid,
      quality: webpQuality,
      ...(roofs && hasRoofs && { roofs: true }),
      ...(tracing && hasTracing && { tracing: true }),
      ...(gmTexts && { gmTexts: true }),
      ...(light === 'none' && { light: false }),
      ...(light !== 'none' &&
        light !== 'map' && {
          ambient: AMBIENT_PRESETS.find((p) => p.id === light)?.ambient ?? 'ffffff',
        }),
    };
    if (each) {
      if (await controller.exportFloorsWithDialog({ format, floorId: null, ...image }))
        await finished();
      return;
    }
    if (format === 'lcscene') {
      const done = await controller.exportSceneWithDialog({
        pixelsPerGrid,
        quality: webpQuality,
        ...(several && sceneFloors !== 'all' && { floorId: sceneFloors }),
        ...(light === 'none' && { light: false }),
        ...(gmTexts && { gmTexts: true }),
      });
      if (done) await finished();
      return;
    }
    const result = await controller.exportWithDialog({
      ...image,
      format,
      floorId: floorId === '' ? null : floorId,
    });
    if (result) await finished();
  }
</script>

<form class="panel" data-testid="export-panel" onsubmit={(e) => void submit(e)}>
  <h2>Export</h2>
  <label>
    Format
    <select bind:value={format} data-testid="export-format">
      <option value="dd2vtt">Universal VTT (.dd2vtt) – Foundry</option>
      <option value="png">PNG image</option>
      <option value="webp">WebP image</option>
      <option value="lcscene">Foundry scene with levels (.lcscene)</option>
    </select>
  </label>
  <label>
    Image size (longest side)
    <select
      value={String(maxSide)}
      onchange={(e) => {
        chooseSize(e.currentTarget.value);
      }}
      data-testid="export-image-size"
    >
      {#each IMAGE_SIZES as s (s.maxSide)}<option value={String(s.maxSide)}>
          {s.title}
        </option>{/each}
      <option value="own">Own: pixels per grid cell</option>
    </select>
  </label>
  <label>
    Pixels per grid cell
    <input
      type="number"
      bind:value={pixelsPerGrid}
      min={PIXELS_PER_GRID.min}
      max={PIXELS_PER_GRID.max}
      required
      oninput={() => (maxSide = 'own')}
    />
  </label>
  {#if compressed}
    <label>
      Image quality (1–100)
      <input
        type="number"
        bind:value={quality}
        min="1"
        max="100"
        step="1"
        required
        disabled={lossless}
        title="Lower makes smaller files. 90 is hard to tell from the original"
        data-testid="export-quality"
      />
    </label>
    <label class="check" title="Every pixel stays exact">
      <input type="checkbox" bind:checked={lossless} data-testid="export-lossless" /> Without loss (much
      larger file)
    </label>
  {/if}
  {#if several && scene}
    <label>
      Floors
      <select bind:value={sceneFloors} data-testid="export-scene-floors">
        <option value="all">All as levels of one scene</option>
        <option value={EACH}>Each as a scene of its own</option>
        {#each ui.map?.floors ?? [] as floor (floor.id)}
          <option value={floor.id}>Only: {floor.name}</option>
        {/each}
      </select>
    </label>
  {:else if several}
    <label>
      Floor
      <select bind:value={floorId} data-testid="export-floor">
        {#each ui.map?.floors ?? [] as floor (floor.id)}
          <option value={floor.id}>{floor.name}</option>
        {/each}
        <option value={EACH}>Every floor (one file each)</option>
      </select>
    </label>
  {/if}
  {#if !scene}
    <label class="check">
      <input type="checkbox" bind:checked={grid} /> Draw the grid into the image
    </label>
  {/if}
  {#if hasRoofs && !scene}
    <label
      class="check"
      title="Off: players see into the buildings. The Foundry scene always has the roofs and hides them when a token enters"
    >
      <input type="checkbox" bind:checked={roofs} data-testid="export-roofs" /> Draw the roofs
    </label>
  {/if}
  {#if hasTracing && !scene}
    <label class="check" title="The picture lies under the map, as opaque as in the editor">
      <input type="checkbox" bind:checked={tracing} data-testid="export-tracing" /> Draw the tracing image
    </label>
  {/if}
  {#if gmCount > 0}
    <label class="check" title="Off: players cannot read them in the image">
      <input type="checkbox" bind:checked={gmTexts} data-testid="export-gm-texts" /> Draw the game
      master’s texts ({gmCount})
    </label>
    {#if !gmTexts}
      <p class="hint" data-testid="export-gm-hint">
        {gmCount === 1 ? '1 text' : `${String(gmCount)} texts`} for the game master {gmCount === 1
          ? 'is'
          : 'are'} left out.
      </p>
    {/if}
  {/if}
  {#if hasLight}
    <label>
      Light
      <select bind:value={light} data-testid="export-light">
        <option value="map">As in the map</option>
        <option value="none">Without light</option>
        {#each AMBIENT_PRESETS as p (p.id)}<option value={p.id}>{p.title}</option>{/each}
      </select>
    </label>
  {/if}
  <p class="hint" data-testid="export-size">
    {size.width} × {size.height} px.
    {#if format === 'dd2vtt'}
      Walls and doors of the visible layers are included; Foundry draws its own grid.
    {/if}
    {#if scene}
      {#if several && sceneFloors !== 'all'}
        A scene with one level, without stairs to other floors.
      {:else}
        One image per floor, with walls, doors, lights, stairs and floors as levels.
      {/if}
      Import it in Foundry V14 with the Lumencarta importer module.
    {/if}
    {#if tooLarge}
      <strong>WebP allows at most {WEBP_MAX} px per side: lower the pixels per grid cell.</strong>
    {:else if size.width > LARGE || size.height > LARGE}
      <strong>A very large image: Foundry may load it slowly.</strong>
    {/if}
  </p>
  {#if running}
    <progress max="1" value={ui.exportProgress ?? 0}></progress>
  {/if}
  <div class="actions">
    <button type="button" onclick={() => (ui.exportOpen = false)} disabled={running}>Cancel</button>
    <button type="submit" disabled={running || tooLarge}>Export…</button>
  </div>
</form>

<style>
  .panel {
    position: absolute;
    top: 52px;
    right: 12px;
    z-index: 5;
    display: grid;
    /* A long option text must not widen the panel. */
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    width: 280px;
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
    margin: 0 0 4px;
    font-size: 14px;
  }
  label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 3px;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input,
  select {
    background: #12151b;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
  }
  option {
    background: #12151b;
    color: #d6dae2;
  }
  .hint {
    margin: 0;
    color: #9aa3b2;
  }
  .hint strong {
    color: #f0c46a;
    font-weight: normal;
  }
  input:disabled {
    opacity: 0.4;
  }
  progress {
    width: 100%;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 9px;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
