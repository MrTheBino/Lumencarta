import { byCode } from './draft';
import type { AssetSource, PackDraft } from './draft';

/** What a new version changes against the pack it was opened from (ADR-0022). */
export interface PackDiff {
  readonly added: readonly string[];
  /** Gone from the pack: maps that use them will show placeholders. */
  readonly removed: readonly string[];
  /** Same image under a new path: maps that use the old path will show placeholders. */
  readonly renamed: readonly { readonly from: string; readonly to: string }[];
  /** Assets whose tags changed. */
  readonly retagged: readonly string[];
  readonly idChanged: boolean;
}

const sourceKey = (s: AssetSource) =>
  s.type === 'pack' ? `pack:${String(s.offset)}:${String(s.size)}` : `file:${s.file}`;

function tagsByPath(draft: PackDraft): Map<string, string> {
  const map = new Map<string, string[]>();
  for (const [tag, paths] of Object.entries(draft.tags))
    for (const p of paths) map.set(p, [...(map.get(p) ?? []), tag]);
  return new Map([...map].map(([p, ts]) => [p, ts.sort(byCode).join('\n')]));
}

export function diffPacks(before: PackDraft, after: PackDraft): PackDiff {
  const beforePaths = new Map(before.assets.map((a) => [a.path, a]));
  const afterPaths = new Map(after.assets.map((a) => [a.path, a]));
  const afterBySource = new Map(after.assets.map((a) => [sourceKey(a.source), a.path]));
  const renamed: { from: string; to: string }[] = [];
  const removed: string[] = [];
  for (const [path, a] of beforePaths) {
    if (afterPaths.has(path)) continue;
    const to = afterBySource.get(sourceKey(a.source));
    if (to !== undefined && !beforePaths.has(to)) renamed.push({ from: path, to });
    else removed.push(path);
  }
  const renamedTo = new Set(renamed.map((r) => r.to));
  const added = [...afterPaths.keys()].filter((p) => !beforePaths.has(p) && !renamedTo.has(p));
  const tb = tagsByPath(before);
  const ta = tagsByPath(after);
  const retagged = [...afterPaths.keys()].filter(
    (p) => beforePaths.has(p) && (tb.get(p) ?? '') !== (ta.get(p) ?? ''),
  );
  return {
    added: added.sort(byCode),
    removed: removed.sort(byCode),
    renamed: renamed.sort((a, b) => byCode(a.from, b.from)),
    retagged: retagged.sort(byCode),
    idChanged: before.meta.id !== after.meta.id,
  };
}
