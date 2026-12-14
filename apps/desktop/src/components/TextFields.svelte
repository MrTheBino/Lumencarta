<script lang="ts">
  import { findFont, MAP_FONTS, TEXT_MAX_LENGTH, TEXT_SIZE_LIMITS } from '@lumencarta/core';
  import {
    DEFAULT_BOX,
    DEFAULT_OUTLINE,
    type TextChange,
    type TextValues,
  } from '../editor/text-options';

  interface Props {
    values: TextValues;
    /** The words are left out while several texts are changed together. */
    words?: boolean;
    /** Every key counts (the text tool), or only the finished text (one undo step). */
    live?: boolean;
    onchange: (change: TextChange) => void;
  }
  let { values, words = true, live = false, onchange }: Props = $props();

  const faces = $derived(findFont(values.font)?.faces);
  const color = (v: string) => v.slice(1).toLowerCase();
  /** Runs `use` with the number typed, when it is one within the limits. */
  function number(v: string, min: number, max: number, use: (n: number) => void): void {
    const n = Number(v);
    if (v.trim() !== '' && Number.isFinite(n)) use(Math.min(max, Math.max(min, n)));
  }
</script>

{#if words}
  <label>
    Text
    <textarea
      rows="3"
      maxlength={TEXT_MAX_LENGTH}
      value={values.text}
      placeholder="Type here…"
      oninput={(e) => {
        if (live) onchange({ text: e.currentTarget.value });
      }}
      onchange={(e) => {
        if (!live) onchange({ text: e.currentTarget.value });
      }}
      data-testid="text-words"></textarea>
  </label>
{/if}
<label>
  Font
  <select
    value={values.font}
    onchange={(e) => {
      onchange({ font: e.currentTarget.value });
    }}
    data-testid="text-font"
  >
    {#each MAP_FONTS as f (f.id)}<option value={f.id}>{f.title}</option>{/each}
    {#if !faces}<option value={values.font}>{values.font} (not known)</option>{/if}
  </select>
</label>
<div class="row">
  <label>
    Size (cells)
    <input
      type="number"
      min={TEXT_SIZE_LIMITS.min}
      max={TEXT_SIZE_LIMITS.max}
      step="0.1"
      value={values.size}
      onchange={(e) => {
        number(e.currentTarget.value, TEXT_SIZE_LIMITS.min, TEXT_SIZE_LIMITS.max, (size) => {
          onchange({ size });
        });
      }}
      data-testid="text-size"
    />
  </label>
  <label>
    Rotation °
    <input
      type="number"
      step="15"
      value={Math.round(values.rotation * 10) / 10}
      onchange={(e) => {
        number(e.currentTarget.value, -360, 360, (rotation) => {
          onchange({ rotation });
        });
      }}
      data-testid="text-rotation"
    />
  </label>
</div>
<div class="row">
  <label class="check" title={faces?.bold ? '' : 'This font has no bold letters'}>
    <input
      type="checkbox"
      checked={values.bold}
      disabled={!faces?.bold && !values.bold}
      onchange={(e) => {
        onchange({ bold: e.currentTarget.checked });
      }}
      data-testid="text-bold"
    /> Bold
  </label>
  <label class="check" title={faces?.italic ? '' : 'This font has no italic letters'}>
    <input
      type="checkbox"
      checked={values.italic}
      disabled={!faces?.italic && !values.italic}
      onchange={(e) => {
        onchange({ italic: e.currentTarget.checked });
      }}
      data-testid="text-italic"
    /> Italic
  </label>
</div>
<div class="row">
  <label>
    Align
    <select
      value={values.align}
      onchange={(e) => {
        onchange({ align: e.currentTarget.value as TextValues['align'] });
      }}
      data-testid="text-align"
    >
      <option value="left">Left</option>
      <option value="center">Centre</option>
      <option value="right">Right</option>
    </select>
  </label>
  <label title="Lines break at this width in cells; empty: only at your own line breaks">
    Line width
    <input
      type="number"
      min="0.1"
      max="1000"
      step="0.5"
      placeholder="none"
      value={values.width ?? ''}
      onchange={(e) => {
        const v = e.currentTarget.value;
        if (v.trim() === '') onchange({ width: null });
        else
          number(v, 0.1, 1000, (width) => {
            onchange({ width });
          });
      }}
      data-testid="text-width"
    />
  </label>
</div>
<label class="check">
  <input
    type="color"
    value={`#${values.color}`}
    onchange={(e) => {
      onchange({ color: color(e.currentTarget.value) });
    }}
    data-testid="text-color"
  /> Colour
</label>
<div class="row">
  <label class="check">
    <input
      type="checkbox"
      checked={values.outline !== null}
      onchange={(e) => {
        onchange({ outline: e.currentTarget.checked ? DEFAULT_OUTLINE : null });
      }}
      data-testid="text-outline"
    /> Outline
  </label>
  {#if values.outline}
    {@const outline = values.outline}
    <input
      type="color"
      aria-label="Colour of the outline"
      value={`#${outline.color}`}
      onchange={(e) => {
        onchange({ outline: { ...outline, color: color(e.currentTarget.value) } });
      }}
    />
    <input
      type="range"
      aria-label="Width of the outline"
      min="0.01"
      max="0.2"
      step="0.01"
      value={outline.width}
      onchange={(e) => {
        onchange({ outline: { ...outline, width: Number(e.currentTarget.value) } });
      }}
      data-testid="text-outline-width"
    />
  {/if}
</div>
<div class="row">
  <label class="check">
    <input
      type="checkbox"
      checked={values.box !== null}
      onchange={(e) => {
        onchange({ box: e.currentTarget.checked ? DEFAULT_BOX : null });
      }}
      data-testid="text-box"
    /> Box
  </label>
  {#if values.box}
    {@const box = values.box}
    <input
      type="color"
      aria-label="Colour of the box"
      value={`#${box.fill}`}
      onchange={(e) => {
        onchange({ box: { ...box, fill: color(e.currentTarget.value) } });
      }}
    />
    <input
      type="range"
      aria-label="Opacity of the box"
      min="0"
      max="1"
      step="0.05"
      value={box.opacity}
      onchange={(e) => {
        onchange({ box: { ...box, opacity: Number(e.currentTarget.value) } });
      }}
      data-testid="text-box-opacity"
    />
  {/if}
</div>
<label>
  Opacity {Math.round(values.opacity * 100)} %
  <input
    type="range"
    min="0"
    max="1"
    step="0.05"
    value={values.opacity}
    onchange={(e) => {
      onchange({ opacity: Number(e.currentTarget.value) });
    }}
    data-testid="text-opacity"
  />
</label>
<label class="check" title="Left out of exports unless you ask for it; marked violet in the editor">
  <input
    type="checkbox"
    checked={values.audience === 'gm'}
    onchange={(e) => {
      onchange({ audience: e.currentTarget.checked ? 'gm' : 'all' });
    }}
    data-testid="text-gm"
  /> Only for the game master
</label>

<style>
  label {
    display: grid;
    gap: 2px;
    min-width: 0;
    color: #9aa3b2;
  }
  label.check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .row {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    align-items: center;
    gap: 8px;
  }
  textarea,
  select,
  input[type='number'] {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 2px 4px;
    background: #222832;
    border: 1px solid #343b47;
    border-radius: 4px;
    color: #d6dae2;
    font: inherit;
  }
  textarea {
    resize: vertical;
  }
  input[type='range'] {
    min-width: 0;
    width: 100%;
  }
</style>
