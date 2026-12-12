<script lang="ts">
  import {
    BUILTIN_GRADIENTS,
    cleanSurfaceColor,
    type GradientStop,
    type SurfaceColor,
    type TintMode,
  } from '@lumencarta/core';
  import GradientFields from './GradientFields.svelte';

  interface Props {
    /** The colours now; undefined: as the texture is. */
    value: SurfaceColor | undefined;
    /** How a tint works when the colours do not say (Q-154). */
    fallback?: TintMode;
    title?: string;
    testid: string;
    /** The new colours, or null for the plain texture. */
    onchange: (color: SurfaceColor | null) => void;
  }
  let { value, fallback = 'multiply', title = 'Colours', testid, onchange }: Props = $props();

  const SLIDERS = [
    {
      key: 'hue',
      label: 'Hue',
      min: -180,
      max: 180,
      step: 5,
      show: (v: number) => `${String(v)}°`,
    },
    ...(
      [
        ['saturation', 'Saturation'],
        ['brightness', 'Brightness'],
        ['contrast', 'Contrast'],
      ] as const
    ).map(([key, label]) => ({
      key,
      label,
      min: -1,
      max: 1,
      step: 0.05,
      show: (v: number) => `${String(Math.round(v * 100))} %`,
    })),
  ] as const;

  /** The slider being dragged: its value shows, the map changes when it is let go. */
  let dragging = $state<{ key: string; value: number } | null>(null);

  function change(next: SurfaceColor): void {
    onchange(cleanSurfaceColor({ ...value, ...next }, fallback) ?? null);
  }
</script>

<details open={value !== undefined} data-testid={testid}>
  <summary>{title}</summary>
  {#if value?.gradient}
    <div class="row">
      Gradient
      <button
        onclick={() => {
          change({ gradient: undefined });
        }}
        data-testid="{testid}-gradient-none"
      >
        None
      </button>
    </div>
    <GradientFields
      stops={value.gradient}
      testid="{testid}-gradient"
      onchange={(gradient: GradientStop[]) => {
        change({ gradient });
      }}
    />
  {:else}
    <div class="row">
      <label>
        Tint
        <input
          type="color"
          value={`#${value?.tint ?? 'ffffff'}`}
          title="The colour of the colourable part, or of the whole image without one"
          onchange={(e) => {
            change({ tint: e.currentTarget.value.slice(1).toLowerCase() });
          }}
          data-testid="{testid}-tint"
        />
      </label>
      {#if value?.tint !== undefined}
        <select
          aria-label="How the tint works"
          title="On images without a colourable part: keep their own colours visible, or replace them"
          value={value.tintMode ?? fallback}
          onchange={(e) => {
            change({ tintMode: e.currentTarget.value as TintMode });
          }}
          data-testid="{testid}-mode"
        >
          <option value="multiply">Over its colours</option>
          <option value="recolor">Replaces them</option>
        </select>
        <button
          onclick={() => {
            change({ tint: undefined });
          }}
          data-testid="{testid}-tint-none"
        >
          None
        </button>
      {/if}
      <button
        title="A colour for every brightness instead of one tint"
        onclick={() => {
          change({ tint: undefined, gradient: BUILTIN_GRADIENTS[0]?.stops });
        }}
        data-testid="{testid}-gradient-add"
      >
        Gradient…
      </button>
    </div>
  {/if}
  {#each SLIDERS as s (s.key)}
    {@const current = value?.adjust?.[s.key] ?? 0}
    <label class="slider">
      {s.label}
      {s.show(dragging?.key === s.key ? dragging.value : current)}
      <input
        type="range"
        min={s.min}
        max={s.max}
        step={s.step}
        value={current}
        oninput={(e) => {
          dragging = { key: s.key, value: Number(e.currentTarget.value) };
        }}
        onchange={(e) => {
          dragging = null;
          change({ adjust: { ...value?.adjust, [s.key]: Number(e.currentTarget.value) } });
        }}
        data-testid="{testid}-{s.key}"
      />
    </label>
  {/each}
  <button
    disabled={value === undefined}
    onclick={() => {
      onchange(null);
    }}
    data-testid="{testid}-reset"
  >
    Reset colours
  </button>
</details>

<style>
  details {
    display: grid;
    gap: 4px;
  }
  summary {
    cursor: pointer;
    color: #9aa3b2;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  label {
    color: #9aa3b2;
  }
  input[type='color'] {
    width: 36px;
    height: 24px;
    padding: 0;
    border: none;
    background: none;
  }
  .row label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .slider {
    display: grid;
    gap: 2px;
  }
  input[type='range'] {
    width: 100%;
  }
  button {
    padding: 3px 8px;
    background: #1b2028;
    border: 1px solid #2c323d;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  select {
    flex: 1 1 60px;
    min-width: 0;
    background: #1b2028;
    border: 1px solid #2c323d;
    border-radius: 4px;
    color: inherit;
    font: inherit;
  }
</style>
