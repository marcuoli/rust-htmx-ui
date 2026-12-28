import {createHash} from 'node:crypto';

const repository = 'https://github.com/marcuoli/htmx-ui-assets';
const scripts = ['ui-runtime.js', 'ui-feedback.js', 'echarts-format.js', 'ui-htmx-charts.js'];
const vendorFiles = [
  'ui-core.js', 'ui-core-ws.js', 'frontend-versions.json', 'frontend-LICENSES.txt',
  'echarts.min.js', 'echarts.LICENSE.txt', 'echarts.NOTICE.txt', 'echarts-d3.LICENSE.txt',
  'zrender.LICENSE.txt', 'tslib.LICENSE.txt', 'tslib.CopyrightNotice.txt', 'echarts.provenance.json',
];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function verified(read, path, checksum, size) {
  const bytes = await read(path);
  if (sha256(bytes) !== checksum || (size !== undefined && bytes.length !== size)) {
    throw new Error('Shared asset differs from its pinned digest: ' + path);
  }
  return bytes;
}

export async function loadSharedRuntime({commit, manifestSHA256, vendorSHA256, licenseSHA256}, read) {
  if (!/^[a-f0-9]{40}$/.test(commit) ||
      !/^[a-f0-9]{64}$/.test(manifestSHA256) ||
      !/^[a-f0-9]{64}$/.test(vendorSHA256) ||
      !/^[a-f0-9]{64}$/.test(licenseSHA256)) {
    throw new Error('Invalid shared runtime pin');
  }
  const [manifestBytes, vendorBytes] = await Promise.all([
    verified(read, 'dist/manifest.json', manifestSHA256),
    verified(read, 'dist/vendor.json', vendorSHA256),
    verified(read, 'LICENSE', licenseSHA256),
  ]);
  const manifest = JSON.parse(manifestBytes);
  const vendor = JSON.parse(vendorBytes);
  const files = Array.isArray(manifest.files) && new Map(manifest.files.map(file => [file.name, file]));
  if (!files || files.size !== scripts.length || manifest.files.length !== scripts.length ||
      scripts.some(name => !files.has(name))) {
    throw new Error('Shared runtime manifest differs from the approved asset list');
  }
  // The shared manifest serves both adapters. Only the Rust allowlist is copied.
  if (!vendor.files || vendorFiles.some(name => !Object.hasOwn(vendor.files, name))) {
    throw new Error('Shared vendor manifest is missing an approved Rust asset');
  }
  const [entries] = await Promise.all([
    Promise.all([
      ...scripts.map(async name => {
        const {sha256: checksum, size} = files.get(name);
        if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid shared asset size: ' + name);
        return [name, await verified(read, 'dist/' + name, checksum, size)];
      }),
      ...vendorFiles.map(async name => [name, await verified(read, 'dist/frameworks/' + name, vendor.files[name])]),
    ]),
    verified(read, 'dist/esbuild.LICENSE.txt', manifest.compiler?.license?.sha256),
  ]);
  return {
    entries, dependencies: vendor.dependencies,
    provenance: {repository, commit, manifestSHA256, vendorSHA256, licenseSHA256},
  };
}
