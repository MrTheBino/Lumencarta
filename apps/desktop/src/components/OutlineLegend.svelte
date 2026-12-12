<script lang="ts">
  import { OUTLINE_COLORS } from '@lumencarta/render';

  // UI-28: what the colours of the outline view mean.
  const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
  const entries = [
    ['Wall', OUTLINE_COLORS.wall],
    ['Door', OUTLINE_COLORS.door],
    ['Open door', OUTLINE_COLORS.openDoor],
    ['Locked door', OUTLINE_COLORS.lockedDoor],
    ['Secret door', OUTLINE_COLORS.secretDoor],
    ['Window', OUTLINE_COLORS.window],
    ['Stairs', OUTLINE_COLORS.connection],
    ['Opening', OUTLINE_COLORS.opening],
    ['Object that blocks light', OUTLINE_COLORS.blocksLight],
  ] as const;
</script>

<ul class="legend" aria-label="Outline colours" data-testid="outline-legend">
  {#each entries as [name, color] (name)}
    <li><span class="line" style:background={hex(color)}></span>{name}</li>
  {/each}
</ul>

<style>
  .legend {
    position: absolute;
    left: 60px;
    bottom: 8px;
    z-index: 3;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    max-width: calc(100% - 320px);
    margin: 0;
    padding: 6px 10px;
    list-style: none;
    background: rgb(18 21 27 / 88%);
    border: 1px solid #343b47;
    border-radius: 6px;
    color: #d6dae2;
    font:
      12px 'Lumencarta Sans',
      sans-serif;
    /* Never in the way of drawing on the map below it. */
    pointer-events: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .line {
    width: 14px;
    height: 3px;
    border-radius: 2px;
  }
</style>
