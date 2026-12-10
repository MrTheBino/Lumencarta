<script lang="ts">
  import type { TextureRef } from '@lumencarta/core';
  import { untrack } from 'svelte';
  import type { PackService } from '../editor/packs';
  import { textureKey } from '../editor/texture-options';

  interface Props {
    packs: PackService;
    texture: TextureRef | null;
    /** Walls are shown as a strip, everything else as a square. */
    strip?: boolean;
    size?: number;
  }
  let { packs, texture, strip = false, size = 64 }: Props = $props();

  let url = $state<string | null>(null);
  /** The image is not in any loaded pack. */
  let missing = $state(false);

  /** Reload only when the texture itself changes, not when an equal reference is passed again. */
  const key = $derived(textureKey(texture));

  $effect(() => {
    url = null;
    missing = false;
    if (key === 'none') return;
    const ref = untrack(() => texture);
    let cancelled = false;
    if (ref)
      void packs.textureThumbUrl(ref).then((u) => {
        if (cancelled) return;
        url = u;
        missing = u === null;
      });
    return () => {
      cancelled = true;
    };
  });
</script>

<span
  class="thumb"
  class:strip
  style:width="{strip ? size * 2 : size}px"
  style:height="{strip ? Math.round(size / 2) : size}px"
>
  {#if texture === null}
    <span class="none">none</span>
  {:else if url}
    <img src={url} alt="" draggable="false" />
  {:else if missing}
    <span class="none" title="The image is not in a loaded pack">no image</span>
  {/if}
</span>

<style>
  .thumb {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    overflow: hidden;
    border-radius: 3px;
    /* chequered background: transparent parts of textures stay visible */
    background: repeating-conic-gradient(#2a303b 0% 25%, #222832 0% 50%) 50% / 12px 12px;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .none {
    color: #8c95a4;
    font-size: 10px;
  }
</style>
