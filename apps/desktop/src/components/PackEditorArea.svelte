<script lang="ts">
  import { kindOfPath, roofStyles } from '@lumencarta/ddpack';
  import { DRAFT_KINDS, type PackEditor } from '../editor/pack-editor.svelte';
  import PackThumb from './PackThumb.svelte';

  interface Props {
    editor: PackEditor;
    /** Puts the draft on the map to try it (the map editor loads it as a temporary pack). */
    ontry: () => void;
  }
  let { editor, ontry }: Props = $props();

  const KIND_TITLES: Record<string, string> = {
    all: 'All',
    objects: 'Objects',
    walls: 'Walls',
    tilesets: 'Floors (tilesets)',
    patterns: 'Floor patterns',
    terrain: 'Terrain',
    paths: 'Paths',
    portals: 'Doors and windows',
    lights: 'Lights',
    roofs: 'Roof styles',
  };
  const LICENSES = [
    'All rights reserved',
    'Personal use only',
    'CC BY 4.0',
    'CC BY-NC 4.0',
    'CC0 1.0',
  ];
  /** The grid shows this many at a time (large packs stay fast). */
  const PAGE = 200;
  let limit = $state(PAGE);
  let newTag = $state('');

  const meta = $derived(editor.draft.meta);
  const shown = $derived(editor.shown);
  const selected = $derived(editor.selection);
  const one = $derived(selected.length === 1 ? selected[0] : undefined);
  const problems = $derived(editor.problems);
  const errors = $derived(problems.filter((p) => p.severity === 'error').length);
  const addKind = $derived(
    editor.kind === 'all' || editor.kind === 'roofs' ? 'objects' : editor.kind,
  );
  const nameOf = (p: string) => p.split('/').pop() ?? p;
  /** Grid label: roof images by style and part ("slate / ridge.png"), others by name. */
  const labelOf = (p: string) =>
    kindOfPath(p) === 'roofs' && p.split('/').length > 3
      ? `${p.split('/')[2] ?? ''} / ${nameOf(p)}`
      : nameOf(p);
  /** The roof style an image belongs to (phase 15), with the parts it lacks. */
  const roofOf = (p: string) =>
    roofStyles(
      editor.draft.assets.map((a) => ({ path: a.path, kind: kindOfPath(a.path) ?? 'other' })),
    ).find((r) => p.startsWith(`${r.folder}/`));

  function click(path: string, e: MouseEvent): void {
    if (e.ctrlKey || e.metaKey)
      editor.selection = selected.includes(path)
        ? selected.filter((p) => p !== path)
        : [...selected, path];
    else if (e.shiftKey && selected.length > 0) {
      const last = selected.at(-1) ?? path;
      const a = shown.indexOf(last);
      const b = shown.indexOf(path);
      editor.selection = shown.slice(Math.min(a, b), Math.max(a, b) + 1);
    } else editor.selection = [path];
  }
  function text(e: Event): string {
    return (e.currentTarget as HTMLInputElement).value;
  }
  function addTag(): void {
    editor.tag(newTag);
    newTag = '';
  }
</script>

<div class="pack-editor" data-testid="pack-editor">
  <header>
    <div class="file">
      <button
        onclick={() => {
          editor.newPack();
        }}
        data-testid="pack-new"
      >
        New
      </button>
      <button onclick={() => void editor.open()} data-testid="pack-open">Open…</button>
      <button
        onclick={() => void editor.save()}
        disabled={errors > 0 || editor.busy}
        title={errors > 0 ? 'Fix the problems below first' : 'Save the pack'}
        data-testid="pack-save"
      >
        Save
      </button>
      <button onclick={() => void editor.save(true)} disabled={errors > 0 || editor.busy}>
        Save as…
      </button>
      <button
        onclick={() => {
          editor.undo();
        }}
        disabled={editor.past.length === 0}
        data-testid="pack-undo"
      >
        Undo
      </button>
      <button
        onclick={() => {
          editor.redo();
        }}
        disabled={editor.future.length === 0}
        data-testid="pack-redo"
      >
        Redo
      </button>
      <button
        onclick={ontry}
        disabled={editor.busy}
        title="Load the pack as it is now on the map, without saving"
        data-testid="pack-try"
      >
        Try on the map
      </button>
      <span class="state">
        {editor.file ? (editor.file.split(/[\\/]/).pop() ?? '') : 'New pack'}{editor.dirty
          ? ' •'
          : ''}
      </span>
    </div>
    <div class="meta">
      <label>
        Name <input
          value={meta.name}
          onchange={(e) => {
            editor.setMeta({ name: text(e) });
          }}
          data-testid="pack-name"
        />
      </label>
      <label>
        Author <input
          value={meta.author}
          onchange={(e) => {
            editor.setMeta({ author: text(e) });
          }}
          data-testid="pack-author"
        />
      </label>
      <label>
        ID
        <span class="row">
          <input
            value={meta.id}
            disabled={editor.original !== null}
            onchange={(e) => {
              editor.setMeta({ id: text(e) });
            }}
            data-testid="pack-id"
          />
          {#if editor.original === null}
            <button
              title="Suggest from author and name"
              onclick={() => {
                editor.suggestId();
              }}
              data-testid="pack-suggest-id"
            >
              ↺
            </button>
          {/if}
        </span>
      </label>
      <label>
        Version
        <span class="row">
          <input
            value={meta.version}
            onchange={(e) => {
              editor.setMeta({ version: text(e) });
            }}
            data-testid="pack-version"
          />
          {#each ['patch', 'minor', 'major'] as const as step (step)}
            <button
              class="bump"
              title="Raise the {step} version"
              onclick={() => {
                editor.bumpVersion(step);
              }}
              data-testid="pack-bump-{step}"
            >
              +{step === 'patch' ? '.1' : step === 'minor' ? '.1.0' : '1'}
            </button>
          {/each}
        </span>
      </label>
      <label>
        Licence
        <input
          list="pack-licenses"
          value={meta.license}
          onchange={(e) => {
            editor.setMeta({ license: text(e) });
          }}
          data-testid="pack-license"
        />
        <datalist id="pack-licenses">
          {#each LICENSES as l (l)}<option value={l}></option>{/each}
        </datalist>
      </label>
      <label>
        Homepage or shop <input
          value={meta.homepage ?? ''}
          onchange={(e) => {
            editor.setMeta({ homepage: text(e) });
          }}
        />
      </label>
      <label class="wide">
        Description <input
          value={meta.description ?? ''}
          onchange={(e) => {
            editor.setMeta({ description: text(e) });
          }}
        />
      </label>
      <div class="cover">
        {#if editor.draft.cover}
          <PackThumb {editor} path={editor.draft.cover} />
          <button
            onclick={() => {
              editor.removeCover();
            }}
          >
            Remove cover
          </button>
        {:else}
          <button onclick={() => void editor.chooseCover()} data-testid="pack-cover">
            Cover image…
          </button>
        {/if}
      </div>
    </div>
  </header>
  <div class="body">
    <nav>
      {#each ['all', ...DRAFT_KINDS, 'roofs'] as k (k)}
        <button
          class:active={editor.kind === k}
          onclick={() => {
            editor.kind = k as typeof editor.kind;
            limit = PAGE;
          }}
          data-testid="pack-kind-{k}"
        >
          {KIND_TITLES[k] ?? k}<small>{editor.counts[k] ?? 0}</small>
        </button>
      {/each}
      <hr />
      {#if editor.kind === 'roofs'}
        <button onclick={() => void editor.addRoofStyle()} data-testid="pack-add-roof">
          + Roof style…
        </button>
        <small class="hint">
          Choose a folder with the four images tiles, edge, ridge and hip, as in DungeonDraft.
        </small>
      {:else}
        <button onclick={() => void editor.addImages(addKind)} data-testid="pack-add-images">
          + Images…
        </button>
        <button onclick={() => void editor.addFolder(addKind)} data-testid="pack-add-folder">
          + Folder…
        </button>
        <small class="hint">
          New images go into {KIND_TITLES[addKind]}. You can also drop files here.
        </small>
      {/if}
    </nav>
    <section class="grid-area">
      <input
        class="search"
        placeholder="Search names and tags"
        bind:value={editor.search}
        data-testid="pack-search"
      />
      <div class="grid" data-testid="pack-grid">
        {#each shown.slice(0, limit) as path (path)}
          <button
            class="item"
            class:selected={selected.includes(path)}
            onclick={(e) => {
              click(path, e);
            }}
            title={path}
            data-testid="pack-item"
          >
            <PackThumb {editor} {path} />
            <span>{labelOf(path)}</span>
          </button>
        {/each}
      </div>
      {#if shown.length > limit}
        <button class="more" onclick={() => (limit += PAGE)}>
          Show more ({shown.length - limit} left)
        </button>
      {/if}
      {#if shown.length === 0}
        <p class="empty">No images here yet. Add images or a folder, or drop files here.</p>
      {/if}
    </section>
    <aside data-testid="pack-details">
      {#if one}
        {@const kind = kindOfPath(one)}
        <PackThumb {editor} path={one} />
        <label>
          Name
          <input
            value={nameOf(one)}
            onchange={(e) => {
              editor.rename(one, text(e));
            }}
            data-testid="pack-rename"
          />
        </label>
        <p class="path">{one}</p>
        {#if kind === 'roofs'}
          {@const roof = roofOf(one)}
          {#if roof}
            <p data-testid="pack-roof-style">
              Roof style “{roof.name}”{roof.missing.length > 0
                ? ` – lacks ${roof.missing.join(', ')}`
                : ': complete'}
            </p>
          {/if}
        {/if}
        {#if kind === 'walls'}
          {#if editor.draft.walls.some((w) => w.texture === one)}
            <button
              onclick={() => {
                editor.removeDefinition(one);
              }}
            >
              Not a wall
            </button>
          {:else}
            <button
              onclick={() => {
                editor.defineWall(one);
              }}
              data-testid="pack-define-wall"
            >
              Use as a wall
            </button>
          {/if}
        {/if}
        {#if kind === 'tilesets' || kind === 'patterns'}
          {#if editor.draft.tilesets.some((t) => t.texture === one)}
            <button
              onclick={() => {
                editor.removeDefinition(one);
              }}
            >
              Not a floor
            </button>
          {:else}
            <button
              onclick={() => {
                editor.defineTileset(one, nameOf(one).replace(/\.[a-z]+$/i, ''));
              }}
              data-testid="pack-define-floor"
            >
              Use as a floor
            </button>
          {/if}
        {/if}
      {:else if selected.length > 1}
        <p>{selected.length} images selected</p>
      {:else}
        <p class="empty">Select images to name, tag or move them.</p>
      {/if}
      {#if selected.length > 0 && !selected.some((p) => kindOfPath(p) === 'roofs')}
        <label>
          Kind
          <select
            value={selected.length === 1 && one ? kindOfPath(one) : ''}
            onchange={(e) => {
              editor.moveTo(text(e) as typeof addKind);
            }}
            data-testid="pack-move"
          >
            {#if selected.length > 1}<option value="">Move to…</option>{/if}
            {#each DRAFT_KINDS as k (k)}<option value={k}>{KIND_TITLES[k]}</option>{/each}
          </select>
        </label>
        <div class="tags">
          {#each one ? editor.tagsOf(one) : [] as t (t)}
            <span class="chip">
              {t}<button
                onclick={() => {
                  editor.untag(t);
                }}
                title="Remove tag"
              >
                ×
              </button>
            </span>
          {/each}
        </div>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            addTag();
          }}
        >
          <input placeholder="Add a tag" bind:value={newTag} data-testid="pack-tag" />
        </form>
        <button
          class="danger"
          onclick={() => {
            editor.remove();
          }}
          data-testid="pack-remove"
        >
          Remove from pack
        </button>
      {/if}
    </aside>
  </div>
  {#if editor.pendingSave}
    {@const p = editor.pendingSave}
    <div class="confirm" role="dialog" aria-label="Save a new version" data-testid="pack-confirm">
      <h3>Save a new version of {meta.name}?</h3>
      {#if p.sameVersion}
        <p>
          The version is still {meta.version}, as in the pack you opened. People who have the pack
          cannot tell the versions apart.
          <button
            onclick={() => {
              editor.bumpVersion('minor');
              void editor.save(p.as, true); // the list above was shown: confirmed
            }}
            data-testid="pack-confirm-bump"
          >
            Raise to the next version and save
          </button>
        </p>
      {/if}
      {#if p.diff.removed.length > 0 || p.diff.renamed.length > 0}
        <p>Maps that use these assets will show placeholders where they were:</p>
        <ul>
          {#each p.diff.removed as r (r)}<li>removed: {r}</li>{/each}
          {#each p.diff.renamed as r (r.from)}<li>renamed: {r.from} → {r.to}</li>{/each}
        </ul>
      {/if}
      <div class="actions">
        <button onclick={() => (editor.pendingSave = null)}>Cancel</button>
        <button onclick={() => void editor.save(p.as, true)} data-testid="pack-confirm-save">
          Save anyway
        </button>
      </div>
    </div>
  {/if}
  <footer data-testid="pack-problems">
    {#if problems.length === 0}
      <span class="ok">Ready to save.</span>
    {:else}
      {#each problems as p (p.message)}
        <button
          class={p.severity}
          onclick={() => {
            if (p.path) editor.selection = [p.path];
          }}
        >
          {p.severity === 'error' ? '✖' : '⚠'}
          {p.message}
        </button>
      {/each}
    {/if}
    {#if editor.message}<span class="message {editor.message.kind}" role="status">
        {editor.message.text}
      </span>{/if}
  </footer>
</div>

<style>
  .bump {
    padding: 2px 5px;
    font-size: 11px;
  }
  .confirm {
    position: absolute;
    left: 50%;
    top: 30%;
    transform: translateX(-50%);
    z-index: 2;
    display: grid;
    gap: 8px;
    width: 460px;
    max-height: 50%;
    overflow-y: auto;
    padding: 14px;
    background: #1a1e26;
    border: 1px solid #6a5a2a;
    border-radius: 6px;
  }
  .confirm h3 {
    margin: 0;
    font-size: 14px;
  }
  .confirm ul {
    margin: 0;
    padding-left: 18px;
    color: #e8d090;
    font-size: 12px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .pack-editor {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: grid;
    grid-template-rows: auto 1fr auto;
    background: #161a21;
    color: #d6dae2;
    font:
      13px 'Lumencarta Sans',
      sans-serif;
  }
  header {
    display: grid;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid #2c323d;
  }
  .file {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .state {
    margin-left: 8px;
    color: #9aa3b2;
  }
  .meta {
    display: grid;
    grid-template-columns: repeat(4, minmax(140px, 1fr)) auto;
    gap: 6px 10px;
    align-items: end;
  }
  .meta .wide {
    grid-column: span 2;
  }
  .cover {
    grid-row: span 2;
    grid-column: 5;
    display: grid;
    gap: 4px;
    justify-items: center;
  }
  label {
    display: grid;
    gap: 2px;
    color: #9aa3b2;
    font-size: 12px;
  }
  .row {
    display: flex;
    gap: 4px;
  }
  .row input {
    flex: 1 1 0;
    width: 0;
  }
  input,
  select {
    background: #222832;
    color: #d6dae2;
    border: 1px solid #343b47;
    border-radius: 4px;
    padding: 4px 6px;
    font: inherit;
    min-width: 0;
  }
  input:disabled {
    opacity: 0.6;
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
  .body {
    display: grid;
    grid-template-columns: 200px 1fr 240px;
    min-height: 0;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px;
    border-right: 1px solid #2c323d;
    overflow-y: auto;
  }
  nav button {
    display: flex;
    justify-content: space-between;
    text-align: left;
  }
  nav button.active {
    border-color: #d9a441;
    color: #f0c46a;
  }
  nav small {
    color: #6c7484;
  }
  hr {
    width: 100%;
    border: none;
    border-top: 1px solid #2c323d;
  }
  .hint {
    color: #6c7484;
  }
  .grid-area {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    overflow-y: auto;
    min-height: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
    gap: 8px;
  }
  .item {
    display: grid;
    gap: 4px;
    justify-items: center;
    padding: 6px;
  }
  .item span {
    max-width: 96px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
  }
  .item.selected {
    border-color: #d9a441;
    background: #2a2418;
  }
  .empty {
    color: #6c7484;
  }
  aside {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-left: 1px solid #2c323d;
    overflow-y: auto;
  }
  .path {
    margin: 0;
    color: #6c7484;
    word-break: break-all;
    font-size: 11px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    background: #2a3140;
    border-radius: 10px;
    padding: 1px 2px 1px 8px;
  }
  .chip button {
    border: none;
    background: none;
    padding: 0 4px;
  }
  .danger {
    border-color: #7a3434;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 12px;
    border-top: 1px solid #2c323d;
    max-height: 96px;
    overflow-y: auto;
  }
  footer .error {
    border-color: #7a3434;
    color: #f0a0a0;
  }
  footer .warning {
    border-color: #6a5a2a;
    color: #e8d090;
  }
  .ok {
    color: #8fd18f;
  }
  .message {
    margin-left: auto;
    color: #9aa3b2;
  }
  .message.error {
    color: #f0a0a0;
  }
</style>
