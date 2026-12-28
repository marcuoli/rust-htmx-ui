import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {loadSharedRuntime} from '../scripts/shared-runtime.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const commit = 'a'.repeat(40);
const scriptNames = ['ui-runtime.js', 'ui-feedback.js', 'echarts-format.js', 'ui-htmx-charts.js'];
const frameworkNames = [
  'ui-core.js', 'ui-core-ws.js', 'frontend-versions.json', 'frontend-LICENSES.txt',
  'echarts.min.js', 'echarts.LICENSE.txt', 'echarts.NOTICE.txt', 'echarts-d3.LICENSE.txt',
  'zrender.LICENSE.txt', 'tslib.LICENSE.txt', 'tslib.CopyrightNotice.txt', 'echarts.provenance.json',
];

function fixture() {
  const license = Buffer.from('MIT license\n');
  const compilerLicense = Buffer.from('esbuild MIT license\n');
  const assets = new Map([...scriptNames, ...frameworkNames].map(name => [name, Buffer.from(name)]));
  const manifest = {
    files: scriptNames.map(name => ({name, sha256: sha256(assets.get(name)), size: assets.get(name).length})),
    compiler: {license: {sha256: sha256(compilerLicense)}},
  };
  const vendor = {
    dependencies: {esbuild: {version: '0.28.2'}},
    files: {...Object.fromEntries(frameworkNames.map(name => [name, sha256(assets.get(name))])),
      'htmx4.min.js': '0'.repeat(64)},
  };
  const payloads = new Map([
    ['LICENSE', license],
    ['dist/esbuild.LICENSE.txt', compilerLicense],
    ...scriptNames.map(name => ['dist/' + name, assets.get(name)]),
    ...frameworkNames.map(name => ['dist/frameworks/' + name, assets.get(name)]),
  ]);
  const pin = {commit, licenseSHA256: sha256(license)};
  function setManifest(file, field, data) {
    const bytes = Buffer.from(JSON.stringify(data));
    payloads.set(file, bytes);
    pin[field] = sha256(bytes);
  }
  setManifest('dist/manifest.json', 'manifestSHA256', manifest);
  setManifest('dist/vendor.json', 'vendorSHA256', vendor);
  async function read(path) {
    assert.ok(payloads.has(path), 'request is outside the approved file list');
    return payloads.get(path);
  }
  return {assets, manifest, vendor, payloads, pin, read, setManifest};
}

test('imports only the approved compiled inventory from the pinned checkout', async () => {
  const {assets, pin, read, vendor} = fixture();
  const shared = await loadSharedRuntime(pin, read);
  assert.deepEqual(shared.entries, [...assets]);
  assert.deepEqual(shared.dependencies, vendor.dependencies);
  assert.equal(shared.provenance.commit, commit);
  await assert.rejects(loadSharedRuntime({...pin, commit: 'main'}, read), /Invalid shared runtime pin/);
});

test('rejects manifest, license, script and framework modifications', async () => {
  const {payloads, pin, read} = fixture();
  for (const path of [
    'dist/manifest.json', 'dist/vendor.json', 'LICENSE', 'dist/esbuild.LICENSE.txt',
    'dist/ui-runtime.js', 'dist/frameworks/ui-core-ws.js',
  ]) {
    const bytes = payloads.get(path);
    payloads.set(path, Buffer.from('corrupt'));
    await assert.rejects(loadSharedRuntime(pin, read), error => error.message.endsWith(path));
    payloads.set(path, bytes);
  }
});

test('rejects duplicate or unexpected manifest paths even with matching manifest digests', async () => {
  const {manifest, vendor, pin, read, setManifest} = fixture();
  const [first, ...rest] = manifest.files;
  for (const name of ['../ui-runtime.js', rest[0].name]) {
    setManifest('dist/manifest.json', 'manifestSHA256', {...manifest, files: [{...first, name}, ...rest]});
    await assert.rejects(loadSharedRuntime(pin, read), /runtime manifest differs from the approved asset list/);
  }
  setManifest('dist/manifest.json', 'manifestSHA256', manifest);
  delete vendor.files['ui-core.js'];
  setManifest('dist/vendor.json', 'vendorSHA256', vendor);
  await assert.rejects(loadSharedRuntime(pin, read), /vendor manifest is missing an approved Rust asset/);
});
