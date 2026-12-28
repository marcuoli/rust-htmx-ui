import {createHash} from 'node:crypto';

const repository = 'https://github.com/marcuoli/htmx-ui-assets';
const names = ['ui-runtime.js', 'ui-feedback.js', 'echarts-format.js', 'ui-htmx-charts.js'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function download(url) {
  const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error(`Shared asset download failed (${response.status}): ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

export async function loadSharedRuntime({commit, manifestSHA256, licenseSHA256}, read = download) {
  if (!/^[a-f0-9]{40}$/.test(commit) ||
      !/^[a-f0-9]{64}$/.test(manifestSHA256) ||
      !/^[a-f0-9]{64}$/.test(licenseSHA256)) {
    throw new Error('Invalid shared runtime pin');
  }
  const url = `https://raw.githubusercontent.com/marcuoli/htmx-ui-assets/${commit}/`;
  const manifestBytes = await read(url + 'dist/manifest.json');
  if (sha256(manifestBytes) !== manifestSHA256) {
    throw new Error('Shared runtime manifest checksum differs from the pin');
  }
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const files = Array.isArray(manifest.files) && new Map(manifest.files.map(file => [file.name, file]));
  if (!files || files.size !== names.length || manifest.files.length !== names.length ||
      names.some(name => !files.has(name))) {
    throw new Error('Shared runtime manifest differs from the approved asset list');
  }
  const [license, compilerLicense, scripts] = await Promise.all([
    read(url + 'LICENSE'),
    read(url + 'dist/esbuild.LICENSE.txt'),
    Promise.all(names.map(async name => {
      const {sha256: checksum, size} = files.get(name);
      const bytes = await read(url + 'dist/' + name);
      if (bytes.length !== size || sha256(bytes) !== checksum) {
        throw new Error('Shared runtime file differs from the manifest: ' + name);
      }
      return [name, bytes];
    })),
  ]);
  if (sha256(license) !== licenseSHA256) {
    throw new Error('Shared runtime license checksum differs from the pin');
  }
  if (sha256(compilerLicense) !== manifest.compiler?.license?.sha256) {
    throw new Error('Shared runtime compiler license checksum differs from the manifest');
  }
  return {license, compilerLicense, scripts, provenance: {repository, commit, manifestSHA256, licenseSHA256}};
}
