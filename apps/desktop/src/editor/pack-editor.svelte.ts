/**
 * The pack editor's state (ADR-0022): the draft with its own undo history, the selection, the
 * kind and search filter, thumbnails, and opening, checking and saving through a `PackHost`.
 */
import { unsaved } from './unsaved.svelte';
import { LUMENCARTA_VERSION } from '@lumencarta/core';
import {
  addFiles,
  addRoofStyle,
  checkPack,
  createDraft,
  defineTileset,
  defineWall,
  diffPacks,
  DRAFT_KINDS,
  hasErrors,
  kindOfPath,
  openPackDraft,
  planPack,
  removeAssets,
  removeDefinition,
  renameAsset,
  setCover,
  setKind,
  setMeta,
  setSet,
  suggestId,
  bumpVersion,
  tagAssets,
  untagAssets,
  type DraftKind,
  type PackDiff,
  type PackDraft,
  type PackMeta,
  type PackProblem,
} from '@lumencarta/ddpack';
import type { PackFile } from '@lumencarta/ddpack';
import type { PackHost } from './pack-host';

/** The Lumencarta version written into saved packs. */
/** Lumencarta's version (R-01: one number, set by `pnpm version:set`). */
export const APP_VERSION = LUMENCARTA_VERSION;

const mimeOf = (path: string) =>
  /\.webp$/i.test(path) ? 'image/webp' : /\.jpe?g$/i.test(path) ? 'image/jpeg' : 'image/png';

export class PackEditor {
  // Drafts are immutable: raw state, so identity comparisons (undo, unsaved changes) hold.
  draft = $state.raw<PackDraft>(createDraft());
  /** The pack as it was opened (to compare a new version against), or null for a new pack. */
  original = $state.raw<PackDraft | null>(null);
  /** The file the draft was opened from or last saved to. */
  file = $state<string | null>(null);
  /** Undo and redo steps (whole drafts: they hold no image bytes). */
  past = $state.raw<PackDraft[]>([]);
  future = $state.raw<PackDraft[]>([]);
  selection = $state<string[]>([]);
  /** The kind shown; 'roofs' shows the roof styles (phase 15). */
  kind = $state<DraftKind | 'all' | 'roofs'>('all');
  search = $state('');
  message = $state<{ kind: 'info' | 'error'; text: string } | null>(null);
  busy = $state(false);
  /** The draft that was last saved or opened (to know about unsaved changes). */
  saved = $state.raw<PackDraft>(createDraft());
  /** A save waiting for the maintainer to confirm what the new version changes. */
  pendingSave = $state.raw<{
    readonly as: boolean;
    readonly diff: PackDiff;
    readonly sameVersion: boolean;
  } | null>(null);
  /** Thumbnail URLs by asset path (a cache, not state). */
  #thumbs: Record<string, Promise<string | null>> = {};

  constructor(private readonly host: PackHost) {
    this.saved = this.draft; // a new pack has nothing to lose yet
  }

  /** Whether the draft may be left: asks when it has unsaved changes (UI-29). */
  mayLeave(): Promise<boolean> {
    return unsaved.mayLeave({
      what: 'pack',
      name: this.draft.meta.name || 'New pack',
      dirty: () => this.dirty,
      save: () => this.save(),
    });
  }

  get dirty(): boolean {
    return this.draft !== this.saved;
  }

  get problems(): PackProblem[] {
    return checkPack(this.draft);
  }

  get diff(): PackDiff | null {
    return this.original ? diffPacks(this.original, this.draft) : null;
  }

  /** Asset counts per kind (the list on the left). */
  get counts(): Record<string, number> {
    const counts: Record<string, number> = { all: 0 };
    for (const a of this.draft.assets) {
      const k = kindOfPath(a.path);
      if (k === null) continue;
      counts['all'] = (counts['all'] ?? 0) + 1;
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return counts;
  }

  /** The assets shown in the grid: of the chosen kind, matching the search. */
  get shown(): string[] {
    const words = this.search.toLowerCase().split(/\s+/).filter(Boolean);
    const tagsOf = this.#tagsByPath();
    return this.draft.assets
      .map((a) => a.path)
      .filter((p) => {
        const k = kindOfPath(p);
        if (k === null || (this.kind !== 'all' && k !== this.kind)) return false;
        const hay = `${p} ${(tagsOf[p] ?? []).join(' ')}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort();
  }

  /** Tags of an asset. */
  tagsOf(path: string): string[] {
    return this.#tagsByPath()[path] ?? [];
  }

  #tagsByPath(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [tag, paths] of Object.entries(this.draft.tags))
      for (const p of paths) out[p] = [...(out[p] ?? []), tag];
    return out;
  }

  /** One undoable change of the draft. */
  #apply(next: PackDraft | string): boolean {
    if (typeof next === 'string') {
      this.message = { kind: 'error', text: next };
      return false;
    }
    if (next === this.draft) return false;
    this.past = [...this.past, this.draft];
    this.future = [];
    this.draft = next;
    const known = new Set(next.assets.map((a) => a.path)); // eslint-disable-line svelte/prefer-svelte-reactivity -- a local lookup, not state
    this.selection = this.selection.filter((p) => known.has(p));
    return true;
  }

  undo(): void {
    const prev = this.past.at(-1);
    if (!prev) return;
    this.future = [this.draft, ...this.future];
    this.past = this.past.slice(0, -1);
    this.draft = prev;
  }

  redo(): void {
    const next = this.future[0];
    if (!next) return;
    this.past = [...this.past, this.draft];
    this.future = this.future.slice(1);
    this.draft = next;
  }

  /** Starts a new pack; asks first about unsaved changes. */
  async startNew(): Promise<void> {
    if (await this.mayLeave()) this.newPack();
  }

  newPack(): void {
    this.#reset(createDraft(), null, null);
  }

  #reset(draft: PackDraft, original: PackDraft | null, file: string | null): void {
    this.draft = draft;
    this.saved = draft;
    this.original = original;
    this.file = file;
    this.past = [];
    this.future = [];
    this.selection = [];
    this.#thumbs = {};
  }

  async open(): Promise<void> {
    if (!(await this.mayLeave())) return;
    const path = await this.host.pickPack();
    if (path === null) return;
    await this.#run(async () => {
      const draft = await openPackDraft(await this.host.openSource(path), baseOf(path));
      this.#reset(draft, draft, path);
      this.message = {
        kind: 'info',
        text: `Opened ${baseOf(path)}: ${String(draft.assets.length)} files.`,
      };
    });
  }

  /** Suggests the ID from author and name (Q-098); only for a pack not saved yet. */
  suggestId(): void {
    if (this.original !== null) return;
    this.#apply(
      setMeta(this.draft, { id: suggestId(this.draft.meta.author, this.draft.meta.name) }),
    );
  }

  setMeta(change: Partial<PackMeta>): void {
    this.#apply(setMeta(this.draft, change));
  }

  /** Adds images chosen in the file dialog (or given) to a kind; selects them. */
  async addImages(kind: DraftKind, files?: readonly string[]): Promise<void> {
    const chosen = files ?? (await this.host.pickImages());
    if (!chosen || chosen.length === 0) return;
    this.#add(kind, chosen);
  }

  /** Adds every image below a folder to a kind. */
  async addFolder(kind: DraftKind, dir?: string): Promise<void> {
    const folder = dir ?? (await this.host.pickFolder());
    if (folder === null) return;
    await this.#run(async () => {
      const files = await this.host.listImages(folder);
      if (files.length === 0) this.message = { kind: 'info', text: `No images in ${folder}.` };
      else this.#add(kind, files);
    });
  }

  /**
   * Adds a roof style from a folder (phase 15): its images named tiles, edge, ridge and hip
   * (directly in the folder) become `textures/roofs/<folder name>/`.
   */
  async addRoofStyle(dir?: string): Promise<void> {
    const folder = dir ?? (await this.host.pickFolder());
    if (folder === null) return;
    await this.#run(async () => {
      const trimmed = folder.replace(/[\\/]+$/, '');
      const inFolder = (await this.host.listImages(folder)).filter((f) => {
        const sep = f.charAt(trimmed.length);
        const rest = f.slice(trimmed.length + 1);
        return (
          f.startsWith(trimmed) &&
          (sep === '/' || sep === '\\') &&
          rest !== '' &&
          !/[\\/]/.test(rest)
        );
      });
      const name = trimmed.split(/[\\/]/).pop() ?? 'roof';
      const result = addRoofStyle(this.draft, name, inFolder);
      if (typeof result === 'string') {
        this.message = { kind: 'error', text: `${trimmed}: ${result}` };
        return;
      }
      if (!this.#apply(result.draft)) return;
      this.selection = result.paths;
      const style = result.folder.split('/').pop() ?? name;
      const ignored =
        result.ignored.length > 0
          ? ` Left out (not tiles, edge, ridge or hip): ${result.ignored.map((f) => f.split(/[\\/]/).pop() ?? f).join(', ')}.`
          : '';
      this.message = {
        kind: 'info',
        text: `Roof style "${style}" added with ${String(result.paths.length)} of its 4 images.${ignored}`,
      };
    });
  }

  #add(kind: DraftKind, files: readonly string[]): void {
    const { draft, paths } = addFiles(
      this.draft,
      files.map((file) => ({ file, kind })),
    );
    if (this.#apply(draft)) {
      this.selection = paths;
      this.message = { kind: 'info', text: `${String(paths.length)} images added to ${kind}.` };
    }
  }

  remove(paths: readonly string[] = this.selection): void {
    this.#apply(removeAssets(this.draft, paths));
  }

  rename(path: string, name: string): void {
    if (this.#apply(renameAsset(this.draft, path, name))) {
      const folder = path.slice(0, path.lastIndexOf('/'));
      this.selection = [`${folder}/${name}`];
    }
  }

  moveTo(kind: DraftKind, paths: readonly string[] = this.selection): void {
    const before = this.draft.assets.map((a) => a.path);
    if (this.#apply(setKind(this.draft, paths, kind)))
      this.selection = this.draft.assets.map((a) => a.path).filter((p) => !before.includes(p));
  }

  tag(tag: string, paths: readonly string[] = this.selection): void {
    this.#apply(tagAssets(this.draft, paths, tag));
  }

  untag(tag: string, paths: readonly string[] = this.selection): void {
    this.#apply(untagAssets(this.draft, paths, tag));
  }

  setSet(set: string, tags: readonly string[]): void {
    this.#apply(setSet(this.draft, set, tags));
  }

  defineWall(path: string): void {
    this.#apply(defineWall(this.draft, path));
  }

  defineTileset(path: string, name: string): void {
    this.#apply(defineTileset(this.draft, path, name));
  }

  removeDefinition(path: string): void {
    this.#apply(removeDefinition(this.draft, path));
  }

  async chooseCover(): Promise<void> {
    const files = await this.host.pickImages();
    const file = files?.[0];
    if (file !== undefined) this.#apply(setCover(this.draft, file));
  }

  removeCover(): void {
    this.#apply(setCover(this.draft, null));
  }

  /** A data URL of an asset's image for its thumbnail (cached); null if it cannot be read. */
  thumbnail(path: string): Promise<string | null> {
    let url = this.#thumbs[path];
    if (!url) {
      url = this.#bytes(path)
        .then((bytes) =>
          bytes ? URL.createObjectURL(new Blob([bytes], { type: mimeOf(path) })) : null,
        )
        .catch(() => null);
      this.#thumbs[path] = url;
    }
    return url;
  }

  async #bytes(path: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const asset = this.draft.assets.find((a) => a.path === path);
    if (!asset) return null;
    if (asset.source.type === 'file')
      return new Uint8Array(await this.host.readFile(asset.source.file));
    if (this.file === null) return null;
    const source = await this.host.openSource(this.file);
    return new Uint8Array(await source.read(asset.source.offset, asset.source.size));
  }

  /** Raises the version (patch, minor, major) as one undo step. */
  bumpVersion(step: 'patch' | 'minor' | 'major'): void {
    this.#apply(setMeta(this.draft, { version: bumpVersion(this.draft.meta.version, step) }));
  }

  /**
   * Writes the draft to a temporary pack and hands it to the map editor (`onTry`), so it can be
   * tried on a map before saving (ADR-0022).
   */
  async tryOnMap(onTry: (file: PackFile) => Promise<void>): Promise<void> {
    if (this.draft.meta.id === '') {
      this.message = {
        kind: 'error',
        text: 'Give the pack an ID first: maps find its assets by it.',
      };
      return;
    }
    await this.#run(async () => {
      const temp = await this.host.tempPackPath(this.draft.meta.id);
      await this.host.write(planPack(this.draft, APP_VERSION), temp, this.file);
      await onTry({
        fileName: baseOf(temp),
        stamp: `try-${String(Date.now())}`,
        open: () => this.host.openSource(temp),
      });
      this.message = { kind: 'info', text: 'The pack is on the map as it is now (not saved).' };
    });
  }

  /**
   * Saves the pack (to its file, or chooses one). Refused while the check finds errors. Returns
   * true when saved.
   */
  async save(as = false, confirmed = false): Promise<boolean> {
    this.pendingSave = null;
    const problems = this.problems;
    if (hasErrors(problems)) {
      this.message = {
        kind: 'error',
        text: `The pack cannot be saved yet: ${problems.find((p) => p.severity === 'error')?.message ?? ''}`,
      };
      return false;
    }
    if (this.original && this.original.meta.id !== this.draft.meta.id) {
      this.message = {
        kind: 'error',
        text: `The ID of a pack stays the same: maps find its assets by "${this.original.meta.id}".`,
      };
      return false;
    }
    const diff = this.diff;
    if (diff && this.original && !confirmed) {
      const sameVersion = this.original.meta.version === this.draft.meta.version;
      if (diff.removed.length > 0 || diff.renamed.length > 0 || sameVersion) {
        this.pendingSave = { as, diff, sameVersion };
        return false;
      }
    }
    const out =
      !as && this.file !== null ? this.file : await this.host.pickSave(this.draft.meta.id);
    if (out === null) return false;
    let ok = false;
    await this.#run(async () => {
      const bytes = await this.host.write(planPack(this.draft, APP_VERSION), out, this.file);
      // The saved pack is what the next version is compared with; its files are now in it.
      const reopened = await openPackDraft(await this.host.openSource(out), baseOf(out));
      this.draft = reopened;
      this.saved = reopened;
      this.original = reopened;
      this.past = [];
      this.future = [];
      this.#thumbs = {};
      this.file = out;
      ok = true;
      this.message = {
        kind: 'info',
        text: `Saved ${baseOf(out)} (${(bytes / 1024 / 1024).toFixed(1)} MB).`,
      };
    });
    return ok;
  }

  async #run(body: () => Promise<void>): Promise<void> {
    this.busy = true;
    try {
      await body();
    } catch (error) {
      this.message = {
        kind: 'error',
        text: error instanceof Error ? error.message : String(error),
      };
    } finally {
      this.busy = false;
    }
  }
}

const baseOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

export { DRAFT_KINDS };
