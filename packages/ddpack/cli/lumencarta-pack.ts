// lumencarta-pack: builds a Lumencarta pack (.lcpack, ADR-0018) from a folder.
//   pnpm lumencarta-pack build <folder> [<out.lcpack>]
import { basename, resolve } from 'node:path';
import { buildPackFolder } from '../src/node/lcpack-build';

const [command, folder, out] = process.argv.slice(2);
if (command !== 'build' || !folder) {
  console.error(
    'Usage: lumencarta-pack build <folder> [<out.lcpack>]\n' +
      'The folder needs pack.json ({"format": "lumencarta-pack", "formatVersion": 1, "id", "name", "version", "author", "license"})\n' +
      'and images under textures/<kind>/ (objects, terrain, walls, portals, paths, lights, …); optional tags.json.',
  );
  process.exit(2);
}
const target = resolve(out ?? `${basename(resolve(folder))}.lcpack`);
try {
  const result = await buildPackFolder(resolve(folder), target, (done, total) => {
    if (done % 1000 === 0 || done === total)
      process.stderr.write(`\r${String(done)} / ${String(total)}`);
  });
  process.stderr.write('\n');
  console.log(
    `Built ${target}: ${String(result.files)} files, ${String(result.images)} images, ${String(result.bytes)} bytes.`,
  );
} catch (error) {
  console.error(`lumencarta-pack: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
