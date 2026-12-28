import {build} from 'esbuild';
import {readFileSync, writeFileSync, existsSync, copyFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {loadSharedRuntime} from './shared-runtime.mjs';

const output = resolve(process.argv[2]);
const readJSON = file => JSON.parse(readFileSync(file, 'utf8'));
const packageInfo = name => readJSON(join('node_modules', name, 'package.json'));
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const manifest = readJSON('package.json');
const lock = readJSON('package-lock.json');
const versions = {
  tailwind: packageInfo('tailwindcss').version,
  htmx: packageInfo('htmx.org').version,
  alpine: packageInfo('@alpinejs/csp').version,
  echarts: packageInfo('echarts').version,
  websocket: packageInfo('htmx-ext-ws').version,
};
for (const [name, version] of Object.entries({...manifest.dependencies, ...manifest.devDependencies})) {
  if (packageInfo(name).version !== version) throw new Error('Installed dependency differs from its exact pin: ' + name);
}
const shared = await loadSharedRuntime(readJSON('runtime/shared-assets.pin.json'));
writeFileSync('runtime/versions.json', JSON.stringify(versions));
const compiled = {
  'ui-core.js': 'runtime/frameworks.js',
  'ui-core-ws.js': 'runtime/frameworks-ws.js',
  'rust-ui.css': 'styles/rust-ui.css',
};
for (const [filename, entry] of Object.entries(compiled)) {
  await build({
    entryPoints: [entry], bundle: true, minify: true, format: 'iife',
    target: 'es2022', legalComments: 'inline', sourcemap: false,
    outfile: join(output, filename),
  });
}
for (const [filename, bytes] of shared.scripts) writeFileSync(join(output, filename), bytes);
writeFileSync(join(output, 'frontend-versions.json'), JSON.stringify(versions, null, 2) + '\n');
let notices = 'htmx-ui-assets (' + shared.provenance.commit + ')\n' + shared.license.toString('utf8') + '\n';
notices += '\nesbuild (htmx-ui-assets compiler)\n' + shared.compilerLicense.toString('utf8') + '\n';
for (const name of ['tailwindcss', 'htmx.org', 'htmx-ext-ws', '@alpinejs/csp', '@vue/reactivity', '@vue/shared']) {
  const root = join('node_modules', name);
  let license = ['LICENSE', 'LICENSE.txt', 'LICENSE.md'].map(file => join(root, file)).find(existsSync);
  if (!license && name === '@alpinejs/csp') {
    const provenance = readJSON('licenses/alpinejs.provenance.json');
    license = 'licenses/alpinejs.txt';
    if (provenance.version !== versions.alpine || hash(license) !== provenance.sha256) {
      throw new Error('Alpine license provenance does not match the selected runtime');
    }
  }
  if (!license) throw new Error('Missing official runtime license for ' + name);
  notices += '\n' + name + ' ' + packageInfo(name).version + '\n' + readFileSync(license, 'utf8') + '\n';
}
writeFileSync(join(output, 'frontend-LICENSES.txt'), notices.trim() + '\n');
writeFileSync(join(output, 'LICENSE.txt'), readFileSync('LICENSE', 'utf8').replaceAll('\r\n', '\n'));

const chartFiles = {
  'echarts.min.js': 'echarts/dist/echarts.min.js',
  'echarts.LICENSE.txt': 'echarts/LICENSE',
  'echarts.NOTICE.txt': 'echarts/NOTICE',
  'echarts-d3.LICENSE.txt': 'echarts/licenses/LICENSE-d3',
  'zrender.LICENSE.txt': 'zrender/LICENSE',
  'tslib.LICENSE.txt': 'tslib/LICENSE.txt',
  'tslib.CopyrightNotice.txt': 'tslib/CopyrightNotice.txt',
};
const chartHashes = {};
for (const [filename, source] of Object.entries(chartFiles)) {
  const original = join('node_modules', source);
  copyFileSync(original, join(output, filename));
  chartHashes[filename] = hash(join(output, filename));
  if (chartHashes[filename] !== hash(original)) throw new Error('Upstream asset copy changed bytes');
}
const chartLock = lock.packages['node_modules/echarts'];
writeFileSync(join(output, 'echarts.provenance.json'), JSON.stringify({
  package: 'echarts', version: versions.echarts, source: chartLock.resolved,
  integrity: chartLock.integrity, distribution: 'dist/echarts.min.js', sha256: chartHashes,
}, null, 2) + '\n');

const dependencies = {};
for (const name of Object.keys({...manifest.dependencies, ...manifest.devDependencies})) {
  const entry = lock.packages['node_modules/' + name];
  dependencies[name] = {version: entry.version, source: entry.resolved, integrity: entry.integrity};
}
const inputs = {};
for (const source of [...Object.values(compiled), 'node_modules/htmx-ext-ws/dist/ws.esm.js']) {
  inputs[source] = source.startsWith('node_modules/') ? hash(source) : createHash('sha256').update(readFileSync(source, 'utf8').replaceAll('\r\n', '\n')).digest('hex');
}
const assets = {};
for (const filename of [
  'ui.css', 'frontend.css', ...Object.keys(compiled), 'frontend-versions.json',
  ...shared.scripts.map(([filename]) => filename),
  'frontend-LICENSES.txt', 'LICENSE.txt', ...Object.keys(chartFiles), 'echarts.provenance.json',
]) {
  assets[filename] = hash(join(output, filename));
}
writeFileSync(join(output, 'frontend.provenance.json'), JSON.stringify({
  dependencies, compilation: {esbuild: packageInfo('esbuild').version, sourcemap: false},
  sharedRuntime: shared.provenance,
  inputEncoding: 'First-party UTF-8/LF; upstream inputs hashed verbatim', inputs, assets,
}, null, 2) + '\n');
