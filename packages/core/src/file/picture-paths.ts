import type { MapState } from '../model/types';

const WINDOWS_DRIVE = /^[a-z]:[\\/]/i;

const isAbsolute = (path: string): boolean => path.startsWith('/') || WINDOWS_DRIVE.test(path);

/** The folder of a file, with its last separator; '' without one. */
const folderOf = (path: string): string =>
  path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

/** `path` as a map file at `mapPath` stores it: relative (with `/`) beside or below the map file. */
export function storedPicturePath(path: string, mapPath: string): string {
  const folder = folderOf(mapPath);
  if (folder === '' || !path.startsWith(folder)) return path;
  return path.slice(folder.length).replaceAll('\\', '/');
}

/** The picture's path on this computer, from how the map file at `mapPath` stores it. */
export function openPicturePath(path: string, mapPath: string): string {
  if (isAbsolute(path)) return path;
  const folder = folderOf(mapPath);
  const windows = WINDOWS_DRIVE.test(mapPath) && !mapPath.includes('/');
  return folder + (windows ? path.replaceAll('/', '\\') : path);
}

/** The map with every tracing image's path changed by `change`; the same map without any. */
export function withPicturePaths(map: MapState, change: (path: string) => string): MapState {
  if (!map.floors.some((f) => f.tracing)) return map;
  return {
    ...map,
    floors: map.floors.map((f) =>
      f.tracing ? { ...f, tracing: { ...f.tracing, path: change(f.tracing.path) } } : f,
    ),
  };
}
