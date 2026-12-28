import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {loadSharedRuntime} from '../scripts/shared-runtime.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const commit = 'a'.repeat(40);
const origin = 'https://raw.githubusercontent.com/marcuoli/htmx-ui-assets/' + commit + '/';

function fixture() {
  const names = ['ui-runtime.js', 'ui-feedback.js', 'echarts-format.js', 'ui-htmx-charts.js'];
  const license = Buffer.from('MIT license\n');
  const compilerLicense = Buffer.from('esbuild MIT license\n');
  const assets = new Map(names.map(name => [name, Buffer.from('(()=>{})();\n')]));
  const manifest = {files: names.map(name => ({
    name, sha256: sha256(assets.get(name)), size: assets.get(name).length,
  })), compiler: {license: {sha256: sha256(compilerLicense)}}};
  const payloads = new Map([
    ['LICENSE', license],
    ['dist/esbuild.LICENSE.txt', compilerLicense],
    ...Array.from(assets, ([name, bytes]) => ['dist/' + name, bytes]),
  ]);
  const pin = {commit, licenseSHA256: sha256(license)};
  function setManifest(data) {
    const bytes = Buffer.from(JSON.stringify(data));
    payloads.set('dist/manifest.json', bytes);
    pin.manifestSHA256 = sha256(bytes);
  }
  setManifest(manifest);
  async function read(url) {
    assert.ok(url.startsWith(origin), 'request does not use the pinned commit');
    const bytes = payloads.get(url.slice(origin.length));
    assert.ok(bytes, 'request is outside the approved file list');
    return bytes;
  }
  return {assets, license, manifest, payloads, pin, read, setManifest};
}

test('pulls only the approved compiled bytes and license at the exact commit', async () => {
  const {assets, license, pin, read} = fixture();
  const shared = await loadSharedRuntime(pin, read);
  assert.deepEqual(shared.scripts, Array.from(assets));
  assert.deepEqual(shared.license, license);
  assert.equal(shared.provenance.commit, commit);
  await assert.rejects(loadSharedRuntime({...pin, commit: 'main'}, read), /Invalid shared runtime pin/);
});

test('rejects tampering and unexpected or duplicate manifest paths', async () => {
  const {manifest, payloads, pin, read, setManifest} = fixture();
  await assert.rejects(loadSharedRuntime({...pin, manifestSHA256: '0'.repeat(64)}, read), /manifest checksum/);
  await assert.rejects(loadSharedRuntime({...pin, licenseSHA256: '0'.repeat(64)}, read), /license checksum/);
  const compilerLicense = payloads.get('dist/esbuild.LICENSE.txt');
  payloads.set('dist/esbuild.LICENSE.txt', Buffer.from('wrong license'));
  await assert.rejects(loadSharedRuntime(pin, read), /compiler license checksum/);
  payloads.set('dist/esbuild.LICENSE.txt', compilerLicense);
  payloads.set('dist/ui-runtime.js', Buffer.from('(()=>{})()!\n'));
  await assert.rejects(loadSharedRuntime(pin, read), /differs from the manifest: ui-runtime\.js/);
  const [first, ...rest] = manifest.files;
  for (const name of ['../ui-runtime.js', rest[0].name]) {
    setManifest({...manifest, files: [{...first, name}, ...rest]});
    await assert.rejects(loadSharedRuntime(pin, read), /approved asset list/);
  }
});
