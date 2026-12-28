import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {loadSharedRuntime} from './shared-runtime.mjs';

const [upstream, pinPath, output] = process.argv.slice(2);
if (!upstream || !pinPath || !output) throw Error('Pass the shared checkout, pin file and staged output directory');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pin = JSON.parse(await readFile(pinPath));
const readShared = path => readFile(join(upstream, path));
const shared = await loadSharedRuntime(pin, readShared);
if (hash(await readShared('package-lock.json')) !== pin.packageLockSHA256) {
  throw Error('Shared frontend lockfile changed during the build');
}

const inputs = {};
for (const file of [
  'styles/components.css', 'styles/feedback.css', 'styles/frontend.css',
  'styles/layout.css', 'styles/rust-ui.css', 'styles/themes.json',
]) {
  inputs[file] = hash((await readFile(file, 'utf8')).replaceAll('\r\n', '\n'));
}
const assets = {};
for (const name of ['ui.css', 'frontend.css', 'rust-ui.css']) {
  assets[name] = hash(await readFile(join(output, name)));
}
const license = (await readFile('LICENSE', 'utf8')).replaceAll('\r\n', '\n');
for (const [name, bytes] of [...shared.entries, ['LICENSE.txt', license]]) {
  await writeFile(join(output, name), bytes);
  assets[name] = hash(bytes);
}
const provenance = {
  dependencies: shared.dependencies,
  compilation: {esbuild: shared.dependencies.esbuild.version, sourcemap: false},
  sharedRuntime: {...shared.provenance, packageLockSHA256: pin.packageLockSHA256},
  inputEncoding: 'Adapter styles UTF-8/LF; shared inputs hashed verbatim',
  inputs, assets,
};
await writeFile(join(output, 'frontend.provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
