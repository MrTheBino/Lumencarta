<script lang="ts">
  import {
    BUILTIN_TEXTURES,
    isAssetElement,
    isPathElement,
    isPatternElement,
    isPortalElement,
    isRoomElement,
    isWallElement,
    isWaterElement,
    isLightElement,
    type Element,
    type TextureRef,
  } from '@lumencarta/core';
  import type { EditorController } from '../editor/controller';
  import type { EditorUiState } from '../editor/ui-state.svelte';
  import LightFields from './LightFields.svelte';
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

  const keyOf = (ref: TextureRef | null) =>
    ref === null ? 'none' : 'builtin' in ref ? `b:${ref.builtin}` : `p:${ref.pack}:${ref.path}`;
  const label = (ref: TextureRef) =>
    'builtin' in ref
      ? (BUILTIN_TEXTURES.find((t) => t.id === ref.builtin)?.title ?? ref.builtin)
      : (ref.path.split('/').pop() ?? ref.path);

  /** Built-ins of a kind plus pack textures of the loaded packs (walls, tilesets) or the catalog. */
  function options(kind: 'wall' | 'floor' | 'portal' | 'path', current: TextureRef | null) {
    const list: { key: string; ref: TextureRef; title: string }[] = BUILTIN_TEXTURES.filter(
      (t) => t.kind === kind,
    ).map((t) => ({
      key: keyOf({ builtin: t.id }),
      ref: { builtin: t.id },
      title: t.title,
    }));
    for (const s of ui.packStatuses) {
      if (s.status !== 'loaded') continue;
      const { id, name } = s.pack.info;
      if (kind === 'wall')
        for (const w of s.pack.walls)
          list.push({
            key: keyOf({ pack: id, path: w.texture }),
            ref: { pack: id, path: w.texture },
            title: `${w.texture.split('/').pop() ?? ''} (${name})`,
          });
      if (kind === 'floor')
        for (const t of s.pack.tilesets)
          list.push({
            key: keyOf({ pack: id, path: t.texture }),
            ref: { pack: id, path: t.texture },
            title: `${t.name || (t.texture.split('/').pop() ?? '')} (${name})`,
          });
    }
    if (kind === 'portal' || kind === 'path')
      for (const e of ui.catalog
        .searchAll({ kinds: [kind === 'portal' ? 'portals' : 'paths'] })
        .slice(0, 400))
        list.push({
          key: keyOf({ pack: e.packId, path: e.path }),
          ref: { pack: e.packId, path: e.path },
          title: `${e.name} (${e.packId})`,
        });
    if (current && !list.some((o) => o.key === keyOf(current)))
      list.unshift({ key: keyOf(current), ref: current, title: label(current) });
    return list;
  }

  const num = (v: string): number | undefined =>
    v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

  function dropAsset(event: DragEvent): void {
    const data = event.dataTransfer?.getData(ASSET_MIME);
    if (!data || !first) return;
    event.preventDefault();
    const asset = JSON.parse(data) as { pack: string; path: string };
    controller.changeSelected('asset.replace', { pack: asset.pack, path: asset.path });
  }
</script>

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
      <LightFields {ui} values={lights[0]} onchange={changeLights} />
    {:else if isRoomElement(first)}
      <h2>Room</h2>
      <label>
        Wall
        <select
          value={keyOf(first.wall)}
          onchange={(e) => {
            const o = options('wall', first.wall).find((x) => x.key === e.currentTarget.value);
            if (o) controller.changeSelected('room.setStyle', { wall: o.ref });
          }}
          data-testid="room-wall"
        >
          {#each options('wall', first.wall) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
      </label>
      <label>
        Floor
        <select
          value={keyOf(first.floor)}
          onchange={(e) => {
            const v = e.currentTarget.value;
            controller.changeSelected('room.setStyle', {
              floor:
                v === 'none'
                  ? null
                  : (options('floor', first.floor).find((x) => x.key === v)?.ref ?? first.floor),
            });
          }}
          data-testid="room-floor"
        >
          <option value="none">No floor</option>
          {#each options('floor', first.floor) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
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
    {:else if isWallElement(first)}
      <h2>Wall</h2>
      <label>
        Texture
        <select
          value={keyOf(first.wall)}
          onchange={(e) => {
            const o = options('wall', first.wall).find((x) => x.key === e.currentTarget.value);
            if (o) controller.changeSelected('wall.setStyle', { wall: o.ref });
          }}
        >
          {#each options('wall', first.wall) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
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
        <select
          value={keyOf(first.texture)}
          onchange={(e) => {
            const o = options('portal', first.texture).find((x) => x.key === e.currentTarget.value);
            if (o) controller.changeSelected('portal.setStyle', { texture: o.ref });
          }}
        >
          {#each options('portal', first.texture) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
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
        <select
          value={keyOf(first.texture)}
          onchange={(e) => {
            const o = options('path', first.texture).find((x) => x.key === e.currentTarget.value);
            if (o) controller.changeSelected('path.update', { texture: o.ref });
          }}
        >
          {#each options('path', first.texture) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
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
    {:else if isPatternElement(first)}
      <h2>Floor</h2>
      <label>
        Texture
        <select
          value={keyOf(first.texture)}
          onchange={(e) => {
            const o = options('floor', first.texture).find((x) => x.key === e.currentTarget.value);
            if (o) controller.changeSelected('pattern.setStyle', { texture: o.ref });
          }}
          data-testid="pattern-texture"
        >
          {#each options('floor', first.texture) as o (o.key)}<option value={o.key}>
              {o.title}
            </option>{/each}
        </select>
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
      12px system-ui,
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
