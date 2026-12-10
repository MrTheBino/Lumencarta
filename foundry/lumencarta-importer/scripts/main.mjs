import { imageType, importLumencartaScene, UPLOAD_ROOT } from './import.mjs';
import { SceneFileError } from './zip.mjs';

/**
 * Lumencarta Importer for Foundry VTT V14 (ADR-0020): adds "Import Lumencarta scene" to the
 * Scenes directory. The calls below follow the V14 client (14.371): `renderSceneDirectory`
 * (ApplicationV2 hook with the HTML element), `FilePicker.browse/createDirectory/upload` on the
 * "data" source, `Scene.create` with `keepId`; embedded IDs are kept by default.
 */

const SOURCE = 'data';

const filePicker = () => foundry.applications.apps.FilePicker.implementation;

/** @type {import('./import.mjs').FoundryCalls} */
const calls = {
  randomId: () => foundry.utils.randomID(),
  async directoryExists(path) {
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const result = await filePicker().browse(SOURCE, parent);
    return (result.dirs ?? []).some(
      (/** @type {string} */ dir) => decodeURIComponent(dir).replace(/\/$/, '') === path,
    );
  },
  async createDirectory(path) {
    await filePicker().createDirectory(SOURCE, path);
  },
  async upload(folder, name, bytes) {
    const file = new File([bytes], name, { type: imageType(name) });
    const result = await filePicker().upload(SOURCE, folder, file, {}, { notify: false });
    if (!result?.path) throw new Error(`Uploading ${name} to ${folder} failed.`);
    return result.path;
  },
  async createScene(data) {
    const Scene = foundry.utils.getDocumentClass('Scene');
    const scene = await Scene.create(data, { keepId: true });
    if (!scene) throw new Error('Foundry did not create the scene.');
    return { id: scene.id, name: scene.name };
  },
};

/** Lets the user pick a `.lcscene` file and imports it. */
function chooseAndImport() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.lcscene';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    const progress = ui.notifications.info(`Importing ${file.name}…`, { permanent: true });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await importLumencartaScene(bytes, file.name, calls);
      ui.notifications.info(
        `Imported "${result.name}" with ${result.images.length} level images (in ${UPLOAD_ROOT}/${result.id}).`,
      );
    } catch (error) {
      const message =
        error instanceof SceneFileError ? error.message : String(error?.message ?? error);
      ui.notifications.error(`Lumencarta import failed: ${message}`);
      if (!(error instanceof SceneFileError)) console.error(error);
    } finally {
      ui.notifications.remove(progress);
    }
  });
  input.click();
}

Hooks.on('renderSceneDirectory', (_app, element) => {
  if (!game.user?.isGM) return;
  const actions = element.querySelector('.header-actions');
  if (!actions || actions.querySelector('[data-lumencarta-import]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset['lumencartaImport'] = '';
  button.innerHTML =
    '<i class="fa-solid fa-file-import" inert></i><span>Import Lumencarta scene</span>';
  button.addEventListener('click', chooseAndImport);
  actions.append(button);
});
