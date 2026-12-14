/** The maps opened or saved last (Q-179): paths, newest first, kept in the app's settings. */
export const RECENT_MAX = 10;

/** The list with `path` on top, each map once. */
export function addRecent(list: readonly string[], path: string): string[] {
  return [path, ...list.filter((p) => p !== path)].slice(0, RECENT_MAX);
}

/** How a map is listed: the name of its file, and the folder it lies in. */
export function recentLabel(path: string): { readonly name: string; readonly folder: string } {
  const at = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return {
    name: path.slice(at + 1).replace(/\.lumencarta$/i, ''),
    // The root keeps its slash.
    folder: at <= 0 ? path.slice(0, at + 1) : path.slice(0, at),
  };
}
