import { roofStyles } from '../pack/roof-styles';
import { baseName, IMAGE_FILE, kindOfPath, PACK_ID, type PackDraft } from './draft';

export interface PackProblem {
  /** Errors block saving; warnings do not. */
  readonly severity: 'error' | 'warning';
  readonly message: string;
  /** The asset it is about, if any (the editor goes there). */
  readonly path?: string;
}

/** Images larger than this many bytes get a warning (they slow down maps). */
export const LARGE_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * What is wrong with a draft before saving (ADR-0022, Q-099). `sizes` gives the byte size of an
 * asset when known (to warn about very large images).
 */
export function checkPack(
  draft: PackDraft,
  sizes: (path: string) => number | undefined = () => undefined,
): PackProblem[] {
  const out: PackProblem[] = [];
  const error = (message: string, path?: string) =>
    out.push({ severity: 'error', message, ...(path !== undefined && { path }) });
  const warning = (message: string, path?: string) =>
    out.push({ severity: 'warning', message, ...(path !== undefined && { path }) });
  const m = draft.meta;
  if (m.name.trim() === '') error('The pack needs a name.');
  if (m.id === '') error('The pack needs an ID (e.g. "mira-dark-forest").');
  else if (!PACK_ID.test(m.id))
    error(`The ID "${m.id}" must be lowercase words with dashes, e.g. "mira-dark-forest".`);
  if (m.version.trim() === '') error('The pack needs a version (e.g. "1.0.0").');
  if (m.author.trim() === '') error('The pack needs an author.');
  if (m.license.trim() === '')
    error('The pack needs a licence: say what others may do with it (e.g. "CC BY 4.0").');
  const images = draft.assets.filter((a) => kindOfPath(a.path) !== null);
  if (images.length === 0) error('The pack has no images yet.');
  const seen = new Set<string>();
  for (const a of draft.assets) {
    if (seen.has(a.path)) error(`"${a.path}" is in the pack twice.`, a.path);
    seen.add(a.path);
    if (kindOfPath(a.path) !== null && !IMAGE_FILE.test(a.path))
      error(`"${baseName(a.path)}" is not a PNG, WebP or JPEG image.`, a.path);
    if (kindOfPath(a.path) === 'other')
      warning(`"${a.path}" is in an unknown folder; Lumencarta will not offer it.`, a.path);
    if (/^textures\/roofs\/[^/]+$/.test(a.path))
      warning(
        `"${baseName(a.path)}" lies directly in the roofs folder; a roof style is a folder with tiles, edge, ridge and hip.`,
        a.path,
      );
    const size = sizes(a.path);
    if (size !== undefined && size > LARGE_IMAGE_BYTES)
      warning(
        `"${baseName(a.path)}" is ${(size / 1024 / 1024).toFixed(1)} MB; large images slow down maps.`,
        a.path,
      );
  }
  for (const w of draft.walls) {
    if (!seen.has(w.texture)) error(`A wall uses "${w.texture}", which is not in the pack.`);
    else {
      const end = w.texture.replace(/(\.[a-z]+)$/i, '_end$1');
      if (!seen.has(end))
        warning(`The wall "${baseName(w.texture)}" has no end cap (${baseName(end)}).`, w.texture);
    }
  }
  // Roof styles (phase 15): every style DungeonDraft and the measured packs have holds exactly
  // these four images (docs/behavior/dungeondraft-pack-format.md).
  const roofs = roofStyles(
    draft.assets.map((a) => ({ path: a.path, kind: kindOfPath(a.path) ?? 'other' })),
  );
  for (const style of roofs) {
    if (style.missing.length > 0)
      error(
        `The roof style "${style.name}" lacks ${style.missing.join(', ')} (a roof style needs tiles, edge, ridge and hip).`,
        Object.values(style.parts)[0],
      );
    for (const p of style.other)
      warning(
        `"${baseName(p)}" in the roof style "${style.name}" is not one of its parts (tiles, edge, ridge, hip).`,
        p,
      );
  }
  for (const t of draft.tilesets)
    if (!seen.has(t.texture)) error(`A floor uses "${t.texture}", which is not in the pack.`);
  for (const [tag, paths] of Object.entries(draft.tags))
    for (const p of paths)
      if (!seen.has(p)) error(`The tag "${tag}" refers to "${p}", which is not in the pack.`);
  for (const [set, tags] of Object.entries(draft.sets))
    for (const t of tags)
      if (!(t in draft.tags))
        warning(`The set "${set}" lists the tag "${t}", which has no assets.`);
  if (draft.cover === null) warning('The pack has no cover image (shown in the packs panel).');
  return out;
}

export const hasErrors = (problems: readonly PackProblem[]): boolean =>
  problems.some((p) => p.severity === 'error');
