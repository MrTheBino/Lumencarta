/**
 * Pack tools of the MCP server (ADR-0022, phase 14): a pack draft held here, edited with the pure
 * draft functions of `@lumencarta/ddpack` and written with the Node writer – the same rules as the
 * app's pack editor (save only without errors, confirm removed or renamed assets and an unchanged
 * version, the ID of an opened pack stays).
 */
import { LUMENCARTA_VERSION } from '@lumencarta/core';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  addFiles,
  addRoofStyle,
  bumpVersion,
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
  setCover,
  setMeta,
  setSet,
  suggestId,
  tagAssets,
  untagAssets,
  type DraftKind,
  type PackDraft,
  type PackMeta,
} from '@lumencarta/ddpack';
import { openFileSource, writePackPlan } from '@lumencarta/ddpack/node';

/** The Lumencarta version written into packs saved by the MCP server. */
const APP_VERSION = LUMENCARTA_VERSION;
const IMAGE = /\.(png|webp|jpe?g)$/i;

export type PackResult = { readonly ok: true } & Record<string, unknown>;
export type PackFailure = {
  readonly ok: false;
  readonly error: { readonly code: string; readonly message: string };
} & Record<string, unknown>;

const fail = (code: string, message: string, extra: Record<string, unknown> = {}): PackFailure => ({
  ok: false,
  error: { code, message },
  ...extra,
});

async function imagesBelow(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const full = join(dir, d.name);
    if (d.isDirectory()) out.push(...(await imagesBelow(full)));
    else if (d.isFile() && IMAGE.test(d.name)) out.push(full);
  }
  return out.sort();
}

export class PackSession {
  #draft: PackDraft | null = null;
  #original: PackDraft | null = null;
  #saved: PackDraft | null = null;
  #file: string | null = null;

  #unsaved(): boolean {
    return this.#draft !== null && this.#draft !== this.#saved;
  }

  /** A short view of the draft: info, counts per kind, problems. */
  summary(): Record<string, unknown> {
    const d = this.#draft;
    if (!d) return { pack: null };
    const counts: Record<string, number> = {};
    for (const a of d.assets) {
      const k = kindOfPath(a.path);
      if (k !== null) counts[k] = (counts[k] ?? 0) + 1;
    }
    return {
      pack: { ...d.meta, cover: d.cover, file: this.#file, unsaved: this.#unsaved() },
      counts,
      tags: Object.fromEntries(Object.entries(d.tags).map(([t, ps]) => [t, ps.length])),
      sets: d.sets,
      walls: d.walls.map((w) => w.texture),
      floors: d.tilesets.map((t) => ({ texture: t.texture, name: t.name })),
      problems: checkPack(d),
    };
  }

  #need(): PackDraft | PackFailure {
    return this.#draft ?? fail('no_pack', 'No pack is open. Use create_pack or open_pack first.');
  }

  #set(next: PackDraft): void {
    this.#draft = next;
  }

  create(meta: Partial<PackMeta>, force: boolean): PackResult | PackFailure {
    if (this.#unsaved() && !force)
      return fail(
        'unsaved',
        'The open pack has unsaved changes. Save it with save_pack, or pass force: true.',
      );
    const id = meta.id ?? suggestId(meta.author ?? '', meta.name ?? '');
    this.#draft = createDraft({ ...meta, id });
    this.#original = null;
    this.#saved = null;
    this.#file = null;
    return { ok: true, ...this.summary() };
  }

  async open(path: string, force: boolean): Promise<PackResult | PackFailure> {
    if (this.#unsaved() && !force)
      return fail(
        'unsaved',
        'The open pack has unsaved changes. Save it with save_pack, or pass force: true.',
      );
    const source = await openFileSource(path);
    try {
      const draft = await openPackDraft(source, path.split(/[\\/]/).pop() ?? path);
      this.#draft = draft;
      this.#original = draft;
      this.#saved = draft;
      this.#file = path;
    } catch (error) {
      return fail('cannot_open', error instanceof Error ? error.message : String(error));
    } finally {
      await source.close();
    }
    return { ok: true, ...this.summary() };
  }

  setInfo(
    change: Partial<PackMeta> & { bump?: 'patch' | 'minor' | 'major'; cover?: string | null },
  ): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    const { bump, cover, ...meta } = change;
    if (meta.id !== undefined && this.#original && meta.id !== this.#original.meta.id)
      return fail(
        'id_fixed',
        `The ID of a pack stays the same: maps find its assets by "${this.#original.meta.id}".`,
      );
    let next = setMeta(d, meta);
    if (bump) next = setMeta(next, { version: bumpVersion(next.meta.version, bump) });
    if (cover !== undefined) next = setCover(next, cover);
    this.#set(next);
    return { ok: true, ...this.summary() };
  }

  async add(
    kind: DraftKind,
    files: readonly string[],
    folder: string | null,
  ): Promise<PackResult | PackFailure> {
    const d = this.#need();
    if ('ok' in d) return d;
    const all = [...files, ...(folder === null ? [] : await imagesBelow(folder))];
    const notImages = all.filter((f) => !IMAGE.test(f));
    if (notImages.length > 0)
      return fail(
        'not_images',
        `Only PNG, WebP and JPEG images can be added: ${notImages.join(', ')}`,
      );
    if (all.length === 0)
      return fail('nothing', 'No images were given (files, or a folder with images).');
    const { draft, paths } = addFiles(
      d,
      all.map((file) => ({ file, kind })),
    );
    this.#set(draft);
    return { ok: true, added: paths };
  }

  /**
   * Adds a roof style (phase 15): the images named tiles, edge, ridge and hip among `files` and
   * directly in `folder` become `textures/roofs/<name>/` (name: the folder's name by default).
   */
  async addRoof(
    name: string | null,
    files: readonly string[],
    folder: string | null,
  ): Promise<PackResult | PackFailure> {
    const d = this.#need();
    if ('ok' in d) return d;
    const direct =
      folder === null
        ? []
        : (await readdir(folder, { withFileTypes: true }))
            .filter((e) => e.isFile() && IMAGE.test(e.name))
            .map((e) => join(folder, e.name))
            .sort();
    const all = [...files, ...direct];
    const styleName =
      name ?? (folder === null ? null : (folder.split(/[\\/]/).filter(Boolean).pop() ?? null));
    if (styleName === null)
      return fail('no_name', 'Give the roof style a name, or a folder to take the name from.');
    const result = addRoofStyle(d, styleName, all);
    if (typeof result === 'string') return fail('no_roof_parts', result);
    this.#set(result.draft);
    return { ok: true, folder: result.folder, added: result.paths, ignored: result.ignored };
  }

  remove(paths: readonly string[]): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    const known = new Set(d.assets.map((a) => a.path));
    const missing = paths.filter((p) => !known.has(p));
    if (missing.length > 0) return fail('not_found', `Not in the pack: ${missing.join(', ')}`);
    this.#set(removeAssets(d, paths));
    return { ok: true, removed: paths };
  }

  tag(paths: readonly string[], tag: string, remove: boolean): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    this.#set(remove ? untagAssets(d, paths, tag) : tagAssets(d, paths, tag));
    return { ok: true, tags: this.#draft?.tags[tag] ?? [] };
  }

  set(set: string, tags: readonly string[]): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    this.#set(setSet(d, set, tags));
    return { ok: true, sets: this.#draft?.sets ?? {} };
  }

  define(
    what: 'wall' | 'floor',
    path: string,
    name: string | undefined,
    color: string | null,
  ): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    if (!d.assets.some((a) => a.path === path))
      return fail('not_found', `Not in the pack: ${path}`);
    this.#set(
      what === 'wall'
        ? defineWall(d, path, color)
        : defineTileset(
            d,
            path,
            name ?? (path.split('/').pop() ?? path).replace(/\.[a-z]+$/i, ''),
            'normal',
            color,
          ),
    );
    return { ok: true, ...this.summary() };
  }

  check(): PackResult | PackFailure {
    const d = this.#need();
    if ('ok' in d) return d;
    return {
      ok: true,
      problems: checkPack(d),
      ...(this.#original && { changes: diffPacks(this.#original, d) }),
    };
  }

  async save(path: string | null, confirm: boolean): Promise<PackResult | PackFailure> {
    const d = this.#need();
    if ('ok' in d) return d;
    const problems = checkPack(d);
    if (hasErrors(problems))
      return fail('has_errors', 'The pack has problems that block saving; see problems.', {
        problems,
      });
    const out = path ?? this.#file;
    if (out === null) return fail('no_path', 'Give a path ending in .lcpack.');
    if (!out.endsWith('.lcpack'))
      return fail('wrong_extension', `A pack must end in .lcpack: ${out}`);
    if (this.#original && !confirm) {
      const changes = diffPacks(this.#original, d);
      const sameVersion = this.#original.meta.version === d.meta.version;
      if (changes.removed.length > 0 || changes.renamed.length > 0 || sameVersion)
        return fail(
          'needs_confirmation',
          (sameVersion
            ? `The version is still ${d.meta.version}: raise it (set_pack_info bump). `
            : '') +
            (changes.removed.length + changes.renamed.length > 0
              ? 'Maps that use the removed or renamed assets will show placeholders. '
              : '') +
            'Save again with confirm: true to save anyway.',
          { changes, sameVersion },
        );
    }
    const result = await writePackPlan(planPack(d, APP_VERSION), out, this.#file);
    // The saved pack is the new base: its files are now in it.
    const source = await openFileSource(out);
    try {
      const reopened = await openPackDraft(source, out.split(/[\\/]/).pop() ?? out);
      this.#draft = reopened;
      this.#original = reopened;
      this.#saved = reopened;
      this.#file = out;
    } finally {
      await source.close();
    }
    return { ok: true, path: out, files: result.files, images: result.images, bytes: result.bytes };
  }
}

export { DRAFT_KINDS };
