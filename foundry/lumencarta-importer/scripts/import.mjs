import { readStoredZip, SceneFileError } from './zip.mjs';

/**
 * Imports a Lumencarta scene package (`.lcscene`, ADR-0020) through the given Foundry calls:
 * uploads the level images to `lumencarta/<scene-id>/` and creates the scene with its levels,
 * walls, lights and regions in one call. Kept free of Foundry globals so it can be tested.
 */

/** The `formatVersion` of `scene.json` this module reads. */
export const FORMAT_VERSION = 1;
/** The folder in the user data that holds the images of every imported scene. */
export const UPLOAD_ROOT = 'lumencarta';

/**
 * The MIME type of a level image by its name: PNG or WebP (the app writes WebP).
 * @param {string} name
 * @returns {string}
 */
export const imageType = (name) =>
  name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/webp';

/**
 * The Foundry calls the import needs.
 * @typedef {object} FoundryCalls
 * @property {() => string} randomId A new document ID (`foundry.utils.randomID`).
 * @property {(path: string) => Promise<boolean>} directoryExists Whether a folder of the user
 *   data exists.
 * @property {(path: string) => Promise<void>} createDirectory Creates a folder of the user data.
 * @property {(folder: string, name: string, bytes: Uint8Array) => Promise<string>} upload Stores a
 *   file and returns its path as Foundry serves it.
 * @property {(data: Record<string, unknown>) => Promise<{ id: string, name: string }>} createScene
 *   Creates the scene, keeping the given `_id` and the IDs of the embedded documents.
 */

/**
 * @typedef {object} ImportResult
 * @property {string} id The new scene's ID.
 * @property {string} name The new scene's name.
 * @property {string[]} images The uploaded image paths.
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads and checks `scene.json` of a package.
 * @param {Map<string, Uint8Array>} files
 * @param {string} fileName
 * @returns {Record<string, unknown>} The scene data.
 */
export function readSceneFile(files, fileName) {
  /** @param {string} message */
  const invalid = (message) => new SceneFileError(`${fileName}: ${message}`);
  const json = files.get('scene.json');
  if (!json) throw invalid('scene.json is missing; this is not a Lumencarta scene package.');
  /** @type {unknown} */
  let file;
  try {
    file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    throw invalid('scene.json is not valid JSON.');
  }
  if (!isObject(file) || file['format'] !== 'lumencarta-scene')
    throw invalid('scene.json is not a Lumencarta scene.');
  const version = file['formatVersion'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    throw invalid('scene.json has no valid format version.');
  if (version > FORMAT_VERSION)
    throw invalid(
      `made by a newer Lumencarta (scene format ${version}); update the Lumencarta Importer module.`,
    );
  const scene = file['scene'];
  if (!isObject(scene) || !Array.isArray(scene['levels']) || scene['levels'].length === 0)
    throw invalid('scene.json has no levels.');
  for (const level of scene['levels']) {
    if (!isObject(level)) throw invalid('scene.json has a level that is not an object.');
    for (const key of ['background', 'foreground']) {
      const image = level[key];
      const src = isObject(image) ? image['src'] : null;
      if (src === null || src === undefined) continue;
      if (typeof src !== 'string' || !files.has(src))
        throw invalid(`the image ${String(src)} of level "${String(level['name'])}" is missing.`);
    }
  }
  return scene;
}

/**
 * Imports a scene package.
 * @param {Uint8Array} bytes The `.lcscene` file.
 * @param {string} fileName For messages.
 * @param {FoundryCalls} foundry
 * @returns {Promise<ImportResult>}
 */
export async function importLumencartaScene(bytes, fileName, foundry) {
  const files = readStoredZip(bytes, fileName);
  const scene = readSceneFile(files, fileName);
  const id = foundry.randomId();
  const folder = `${UPLOAD_ROOT}/${id}`;
  if (!(await foundry.directoryExists(UPLOAD_ROOT))) await foundry.createDirectory(UPLOAD_ROOT);
  await foundry.createDirectory(folder);

  /** @type {Map<string, string>} package path → uploaded path */
  const uploaded = new Map();
  const levels = /** @type {Record<string, unknown>[]} */ (scene['levels']).map((level) => {
    const copy = { ...level };
    for (const key of ['background', 'foreground']) {
      const image = level[key];
      if (isObject(image) && typeof image['src'] === 'string') {
        copy[key] = { ...image, src: image['src'] };
        if (!uploaded.has(image['src'])) uploaded.set(image['src'], '');
      }
    }
    return copy;
  });
  for (const path of uploaded.keys()) {
    const data = /** @type {Uint8Array} */ (files.get(path));
    uploaded.set(path, await foundry.upload(folder, path.replaceAll('/', '-'), data));
  }
  for (const level of levels) {
    for (const key of ['background', 'foreground']) {
      const image = level[key];
      if (isObject(image) && typeof image['src'] === 'string')
        image['src'] = uploaded.get(image['src']);
    }
  }
  const created = await foundry.createScene({ ...scene, _id: id, levels });
  return { id: created.id, name: created.name, images: [...uploaded.values()] };
}
