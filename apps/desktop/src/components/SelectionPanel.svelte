<script lang="ts">
  import {
    isAssetElement,
    isPathElement,
    isPatternElement,
    isPortalElement,
    isRoomElement,
    isWallElement,
    isWaterElement,
    isLightElement,
    isRoofElement,
    objectHeight,
    assetOpacity,
    DEFAULT_POSTS,
    type Element,
    type Posts,
  } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import LightFields from './LightFields.svelte';
  import TexturePicker from './TexturePicker.svelte';
  import type { LightChange } from '../editor/light-options';

  interface Props {
    controller: EditorController;
    ui: EditorUiState;
  }
  let { controller, ui }: Props = $props();

  const ASSET_MIME = 'application/x-lumencarta-asset';

  const selected = $derived.by((): Element[] => {
    const ids = new Set(ui.selection);
    return (ui.map?.floors ?? [])
      .flatMap((f) => f.layers)
      .flatMap((l) => l.elements)
      .filter((e) => ids.has(e.id));
  });
  const first = $derived(selected[0]);
  const assets = $derived(selected.filter(isAssetElement));
  const lights = $derived(selected.filter(isLightElement));
  function changeLights(change: LightChange): void {
    controller.updateSelectedLights(change);
  }
  const layers = $derived(
    (ui.map?.floors ?? []).flatMap((f) =>
      f.layers.map((l) => ({ id: l.id, name: `${f.name} / ${l.name}` })),
    ),
  );

  const num = (v: string): number | undefined =>
    v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

  /** Posts at wall corners (UI-12): built-in, a pack object dropped here, or none. */
  const POST_CHOICES = [
    { id: 'none', title: 'None' },
    { id: 'post-wood', title: 'Wooden posts' },
    { id: 'post-stone', title: 'Stone posts' },
  ];
  function postChoice(posts: Posts | undefined): string {
    if (!posts) return 'none';
    return 'builtin' in posts.texture ? posts.texture.builtin : 'pack';
  }
  function setPosts(command: string, posts: Posts | null): void {
    controller.changeSelected(command, { posts });
  }
  function dropPost(event: DragEvent, command: string, size: number): void {
    const data = event.dataTransfer?.getData(ASSET_MIME);
    if (!data) return;
    event.preventDefault();
    const asset = JSON.parse(data) as { pack: string; path: string };
    setPosts(command, { texture: { pack: asset.pack, path: asset.path }, size });
  }

  function dropAsset(event: DragEvent): void {
    const data = event.dataTransfer?.getData(ASSET_MIME);
    if (!data || !first) return;
    event.preventDefault();
    const asset = JSON.parse(data) as { pack: string; path: string };
    controller.changeSelected('asset.replace', { pack: asset.pack, path: asset.path });
  }
</script>

{#snippet postsFields(command: string, posts: Posts | undefined)}
  <div
    class="posts"
    role="region"
    aria-label="Posts"
    title="Posts at the corners; drop an object from the asset browser here to use it as posts"
    ondragover={(e) => {
      if (e.dataTransfer?.types.includes(ASSET_MIME)) e.preventDefault();
    }}
    ondrop={(e) => {
      dropPost(e, command, posts?.size ?? DEFAULT_POSTS.size);
    }}
  >
    <label>
      Posts
      <select
        value={postChoice(posts)}
        onchange={(e) => {
          const v = e.currentTarget.value;
          setPosts(
            command,
            v === 'none'
              ? null
              : { texture: { builtin: v }, size: posts?.size ?? DEFAULT_POSTS.size },
          );
        }}
        data-testid="posts-choice"
      >
        {#each POST_CHOICES as c (c.id)}<option value={c.id}>{c.title}</option>{/each}
        {#if postChoice(posts) === 'pack'}<option value="pack">Pack object</option>{/if}
      </select>
    </label>
    {#if posts}
      <label>
        Size (cells)
        <input
          type="number"
          min="0.1"
          max="2"
          step="0.05"
          value={posts.size}
          onchange={(e) => {
            const v = num(e.currentTarget.value);
            if (v !== undefined) setPosts(command, { ...posts, size: v });
          }}
          data-testid="posts-size"
        />
      </label>
    {/if}
  </div>
{/snippet}

{#if first}
  <div class="panel" data-testid="selection-panel">
    {#if assets.length > 0}
      <h2>{assets.length > 1 ? `${String(assets.length)} objects` : 'Object'}</h2>
      {#if assets.length === 1 && assets[0]}
        {@const a = assets[0]}
        <div
          class="drop"
          role="region"
          aria-label="Replace the image"
          title="Drop an asset from the browser here to replace the image"
          ondragover={(e) => {
            if (e.dataTransfer?.types.includes(ASSET_MIME)) e.preventDefault();
          }}
          ondrop={dropAsset}
          data-testid="asset-replace"
        >
          {a.path.split('/').pop()}<small>drop an asset here to replace it</small>
        </div>
        <label>
          Rotation °
          <input
            type="number"
            value={Math.round(a.rotation * 10) / 10}
            step="15"
            onchange={(e) => {
              const v = num(e.currentTarget.value);
              if (v !== undefined) controller.updateSelectedAssets({ rotation: v });
            }}
            data-testid="asset-rotation"
          />
        </label>
        <label>
          Scale
          <input
            type="number"
            value={a.scale}
            step="0.1"
            min="0.05"
            max="20"
            onchange={(e) => {
              const v = num(e.currentTarget.value);
              if (v !== undefined) controller.updateSelectedAssets({ scale: v });
            }}
          />
        </label>
      {/if}
      <label class="check">
        <input
          type="checkbox"
          checked={assets.every((a) => a.mirror)}
          onchange={(e) => {
            controller.updateSelectedAssets({ mirror: e.currentTarget.checked });
          }}
          data-testid="asset-mirror"
        /> Mirror (X)
      </label>
      <label class="row">
        Tint
        <input
          type="color"
          value={`#${assets[0]?.tint ?? 'ffffff'}`}
          onchange={(e) => {
            controller.updateSelectedAssets({ tint: e.currentTarget.value.slice(1).toLowerCase() });
          }}
        />
        <button
          onclick={() => {
            controller.updateSelectedAssets({ tint: null });
          }}
        >
          None
        </button>
      </label>
      {#if assets[0]}
        {@const opacity = assetOpacity(assets[0])}
        <label title="See-through objects (UI-25); the drop shadow fades with them">
          Opacity {Math.round(opacity * 100)} %
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={opacity}
            onchange={(e) => {
              const v = num(e.currentTarget.value);
              if (v !== undefined) controller.updateSelectedAssets({ opacity: v });
            }}
            data-testid="asset-opacity"
          />
        </label>
      {/if}
      <label>
        Shadow
        <select
          value={typeof assets[0]?.shadow === 'object' ? 'own' : (assets[0]?.shadow ?? 'default')}
          onchange={(e) => {
            const v = e.currentTarget.value;
            controller.updateSelectedAssets({
              shadow: v === 'own' ? { strength: ui.map?.shadows.objects.strength ?? 0.45 } : v,
            });
          }}
          data-testid="asset-shadow"
        >
          <option value="default">Map default</option>
          <option value="none">None</option>
          <option value="own">Own</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={assets.every((a) => a.blocksLight === true)}
          onchange={(e) => {
            controller.updateSelectedAssets({ blocksLight: e.currentTarget.checked });
          }}
          data-testid="asset-blocks-light"
        /> Blocks light
      </label>
      {#if assets[0]}
        {@const h = objectHeight(assets[0])}
        <label class="row" title="How long a shadow it throws in moon or sun light (cells)">
          Height
          <input
            type="number"
            value={h}
            step="0.25"
            min="0"
            max="20"
            onchange={(e) => {
              const v = num(e.currentTarget.value);
              if (v !== undefined) controller.updateSelectedAssets({ height: v });
            }}
            data-testid="asset-height"
          />
          <button
            disabled={assets.every((a) => a.height === undefined)}
            onclick={() => {
              controller.updateSelectedAssets({ height: null });
            }}
            data-testid="asset-height-default"
          >
            Default
          </button>
        </label>
      {/if}
      {#if typeof assets[0]?.shadow === 'object'}
        {@const own = assets[0].shadow}
        {@const base = ui.map?.shadows.objects}
        <label>
          Strength {Math.round((own.strength ?? base?.strength ?? 0) * 100)} %
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={own.strength ?? base?.strength}
            onchange={(e) => {
              controller.updateSelectedAssets({
                shadow: { ...own, strength: Number(e.currentTarget.value) },
              });
            }}
          />
        </label>
        <label>
          Distance {(own.distance ?? base?.distance ?? 0).toFixed(2)} cells
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={own.distance ?? base?.distance}
            onchange={(e) => {
              controller.updateSelectedAssets({
                shadow: { ...own, distance: Number(e.currentTarget.value) },
              });
            }}
          />
        </label>
        <label>
          Softness {(own.softness ?? base?.softness ?? 0).toFixed(2)} cells
          <input
            type="range"
            min="0"
            max="0.5"
            step="0.01"
            value={own.softness ?? base?.softness}
            onchange={(e) => {
              controller.updateSelectedAssets({
                shadow: { ...own, softness: Number(e.currentTarget.value) },
              });
            }}
          />
        </label>
      {/if}
      <label>
        Layer
        <select
          value=""
          onchange={(e) => {
            if (e.currentTarget.value)
              controller.updateSelectedAssets({}, { layerId: e.currentTarget.value });
          }}
        >
          <option value="">Move to layer…</option>
          {#each layers as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
        </select>
      </label>
      <div class="buttons">
        <button
          title="Backward ([)"
          onclick={() => {
            controller.updateSelectedAssets({}, { order: 'backward' });
          }}
        >
          Back
        </button>
        <button
          title="Forward (])"
          onclick={() => {
            controller.updateSelectedAssets({}, { order: 'forward' });
          }}
        >
          Forward
        </button>
        <button
          title="Duplicate (Ctrl+D)"
          onclick={() => {
            controller.duplicateSelection();
          }}
        >
          Duplicate
        </button>
      </div>
    {:else if lights.length > 0 && lights[0]}
      <h2>{lights.length > 1 ? `${String(lights.length)} lights` : 'Light'}</h2>
      <LightFields {ui} packs={controller.packs} values={lights[0]} onchange={changeLights} />
    {:else if isRoofElement(first)}
      {@const roof = first}
      <h2>Roof</h2>
      <label>
        Form
        <select
          value={roof.form}
          onchange={(e) => {
            controller.dispatchQuiet({
              type: 'roof.update',
              params: { id: roof.id, form: e.currentTarget.value },
            });
          }}
          data-testid="roof-panel-form"
        >
          <option value="hip">Hip roof</option>
          <option value="gable">Gable roof (rectangles)</option>
        </select>
      </label>
      <label>
        Style
        <select
          value={JSON.stringify(roof.style)}
          onchange={(e) => {
            controller.dispatchQuiet({
              type: 'roof.update',
              params: { id: roof.id, style: JSON.parse(e.currentTarget.value) as unknown },
            });
          }}
          data-testid="roof-panel-style"
        >
          {#each controller.roofStyleChoices() as r (JSON.stringify(r.style))}
            <option value={JSON.stringify(r.style)}>{r.title}</option>
          {/each}
        </select>
      </label>
      {#each [{ key: 'pitch', title: 'Pitch °', min: 15, max: 60, step: 5 }, { key: 'overhang', title: 'Overhang (cells)', min: 0, max: 1, step: 0.05 }, { key: 'shade', title: 'Shading', min: 0, max: 1, step: 0.05 }] as f (f.key)}
        <label>
          {f.title}
          <input
            type="number"
            min={f.min}
            max={f.max}
            step={f.step}
            value={roof[f.key as 'pitch' | 'overhang' | 'shade']}
            onchange={(e) => {
              const v = num(e.currentTarget.value);
              if (v !== undefined)
                controller.dispatchQuiet({
                  type: 'roof.update',
                  params: { id: roof.id, [f.key]: v },
                });
            }}
            data-testid="roof-panel-{f.key}"
          />
        </label>
      {/each}
    {:else if isRoomElement(first)}
      <h2>Room</h2>
      <label>
        Wall
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="wall"
          label="Wall"
          value={first.wall}
          testid="room-wall"
          onchoose={(ref) => {
            if (ref) controller.changeSelected('room.setStyle', { wall: ref });
          }}
        />
      </label>
      <label>
        Floor
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="floor"
          label="Floor"
          value={first.floor}
          allowNone
          testid="room-floor"
          onchoose={(ref) => {
            controller.changeSelected('room.setStyle', { floor: ref });
          }}
        />
      </label>
      <label>
        Corners
        <select
          value={first.join}
          onchange={(e) => {
            controller.changeSelected('room.setStyle', { join: e.currentTarget.value });
          }}
        >
          <option value="bevel">Bevelled</option><option value="mitre">Mitred</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.wallShadow !== 'none'}
          onchange={(e) => {
            controller.changeSelected('room.setStyle', {
              wallShadow: e.currentTarget.checked ? 'default' : 'none',
            });
          }}
          data-testid="room-shadow"
        /> Wall shadow
      </label>
      {@render postsFields('room.setStyle', first.posts)}
    {:else if isWallElement(first)}
      <h2>Wall</h2>
      <label>
        Texture
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="wall"
          label="Wall"
          value={first.wall}
          testid="wall-texture"
          onchoose={(ref) => {
            if (ref) controller.changeSelected('wall.setStyle', { wall: ref });
          }}
        />
      </label>
      <label>
        Corners
        <select
          value={first.join}
          onchange={(e) => {
            controller.changeSelected('wall.setStyle', { join: e.currentTarget.value });
          }}
        >
          <option value="bevel">Bevelled</option><option value="mitre">Mitred</option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.closed}
          onchange={(e) => {
            controller.changeSelected('wall.setStyle', { closed: e.currentTarget.checked });
          }}
        /> Closed
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.wallShadow !== 'none'}
          onchange={(e) => {
            controller.changeSelected('wall.setStyle', {
              wallShadow: e.currentTarget.checked ? 'default' : 'none',
            });
          }}
        /> Wall shadow
      </label>
      {@render postsFields('wall.setStyle', first.posts)}
    {:else if isPortalElement(first)}
      <h2>{first.portal === 'window' ? 'Window' : 'Door'}</h2>
      <label>
        Kind
        <select
          value={first.portal}
          onchange={(e) => {
            controller.changeSelected('portal.setStyle', { portal: e.currentTarget.value });
          }}
          data-testid="portal-kind"
        >
          <option value="door">Door</option><option value="secret-door">Secret door</option><option
            value="window"
          >
            Window
          </option>
        </select>
      </label>
      <label>
        Texture
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="portal"
          label="Door or window"
          value={first.texture}
          testid="portal-texture"
          onchoose={(ref) => {
            if (ref) controller.changeSelected('portal.setStyle', { texture: ref });
          }}
        />
      </label>
      <label>
        Width (cells)
        <input
          type="number"
          step="0.25"
          min="0.25"
          value={Math.round((first.width / (ui.map?.cellSizePx ?? 256)) * 100) / 100}
          onchange={(e) => {
            const v = num(e.currentTarget.value);
            if (v) controller.changeSelected('portal.setStyle', { width: v });
          }}
        />
      </label>
      <label>
        State
        <select
          value={first.state}
          onchange={(e) => {
            controller.changeSelected('portal.setState', { state: e.currentTarget.value });
          }}
        >
          <option value="closed">Closed</option><option value="open">Open</option><option
            value="locked"
          >
            Locked
          </option>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.flip}
          onchange={(e) => {
            controller.changeSelected('portal.setStyle', { flip: e.currentTarget.checked });
          }}
        /> Flip
      </label>
    {:else if isPathElement(first)}
      <h2>Path</h2>
      <label>
        Texture
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="path"
          label="Path"
          value={first.texture}
          testid="path-texture"
          onchoose={(ref) => {
            if (ref) controller.changeSelected('path.update', { texture: ref });
          }}
        />
      </label>
      <label>
        Width (cells, empty = texture height)
        <input
          type="number"
          step="0.05"
          min="0.05"
          value={first.width === null
            ? ''
            : Math.round((first.width / (ui.map?.cellSizePx ?? 256)) * 100) / 100}
          onchange={(e) => {
            const v = num(e.currentTarget.value);
            controller.changeSelected('path.update', { width: v ?? null });
          }}
        />
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.closed}
          onchange={(e) => {
            controller.changeSelected('path.update', { closed: e.currentTarget.checked });
          }}
        /> Closed loop
      </label>
      {#if selected.length === 1}
        <p class="hint" data-testid="select-path-hint">
          Drag a point to move it, double-click the line to add a point, right-click a point to
          remove it. Click an end point to extend the path; Enter finishes.
        </p>
      {/if}
    {:else if isPatternElement(first)}
      <h2>Floor</h2>
      <label>
        Texture
        <TexturePicker
          {ui}
          packs={controller.packs}
          kind="pattern"
          label="Floor"
          value={first.texture}
          testid="pattern-texture"
          onchoose={(ref) => {
            if (ref) controller.changeSelected('pattern.setStyle', { texture: ref });
          }}
        />
      </label>
    {:else if isWaterElement(first)}
      <h2>Water</h2>
      <label class="row">
        Deep <input
          type="color"
          value={`#${first.deep}`}
          onchange={(e) => {
            controller.changeSelected('water.setStyle', {
              deep: e.currentTarget.value.slice(1).toLowerCase(),
            });
          }}
        />
      </label>
      <label class="row">
        Shallow <input
          type="color"
          value={`#${first.shallow}`}
          onchange={(e) => {
            controller.changeSelected('water.setStyle', {
              shallow: e.currentTarget.value.slice(1).toLowerCase(),
            });
          }}
        />
      </label>
      <label>
        Blend {first.blend.toFixed(2)} cells
        <input
          type="range"
          min="0.25"
          max="6"
          step="0.25"
          value={first.blend}
          onchange={(e) => {
            controller.changeSelected('water.setStyle', { blend: Number(e.currentTarget.value) });
          }}
        />
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={first.shoreline}
          onchange={(e) => {
            controller.changeSelected('water.setStyle', { shoreline: e.currentTarget.checked });
          }}
        /> Shoreline
      </label>
    {:else}
      <h2>{first.kind}</h2>
    {/if}
    <div class="buttons">
      <button
        class="danger"
        title="Delete"
        onclick={() => {
          controller.deleteSelection();
        }}
        data-testid="selection-delete"
      >
        Delete
      </button>
    </div>
  </div>
{/if}

<style>
  .panel {
    position: absolute;
    top: 8px;
    left: 60px;
    z-index: 4;
    display: grid;
    gap: 6px;
    width: 230px;
    max-height: calc(100% - 24px);
    overflow: auto;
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
    text-transform: capitalize;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
  }
  label.check,
  label.row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input:not([type='range']):not([type='checkbox']):not([type='color']),
  select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 2px 4px;
    font: inherit;
  }
  option {
    background: #12151b;
    color: #d6dae2;
  }
  .drop {
    display: grid;
    padding: 6px;
    border: 1px dashed #4a5262;
    border-radius: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hint {
    margin: 0;
    color: #6c7484;
  }
  .drop small {
    color: #7c8594;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  button {
    background: #222832;
    color: inherit;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 3px 8px;
    font: inherit;
    cursor: pointer;
  }
  button.danger {
    border-color: #8a2b2b;
  }
</style>
