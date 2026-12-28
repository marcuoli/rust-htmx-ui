import {build, version} from 'esbuild';
import {lstat, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, join, resolve} from 'node:path';
import {parseArgs} from 'node:util';

async function compile() {
  const {values: {input, output, help}} = parseArgs({
    options: {input: {type: 'string'}, output: {type: 'string'}, help: {type: 'boolean', short: 'h'}},
  });
  const usage = 'Usage: npm run js -- --input FILE --output FILE';
  if (help) {
    console.log(usage);
    return;
  }
  if (!input || !output) throw new Error(usage);

  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  if (version !== manifest.devDependencies.esbuild) {
    throw new Error('Installed esbuild does not match the exact pin');
  }

  const source = resolve(input);
  const destination = resolve(output);
  const sourceInfo = await stat(source, {bigint: true});
  if (!sourceInfo.isFile()) throw new Error('Input must be a regular file');
  const destinationInfo = await lstat(destination, {bigint: true}).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (destinationInfo) {
    if (!destinationInfo.isFile() || (destinationInfo.mode & 0o222n) === 0n) {
      throw new Error('Output must be a writable regular file');
    }
    if (sourceInfo.dev === destinationInfo.dev && sourceInfo.ino === destinationInfo.ino) {
      throw new Error('Input and output must be different files');
    }
  }

  const contents = (await readFile(source, 'utf8')).replaceAll('\r\n', '\n');
  const {outputFiles, warnings} = await build({
    stdin: {contents, sourcefile: basename(source), loader: 'js'},
    bundle: true, platform: 'browser', format: 'iife', target: 'es2020',
    minify: true, keepNames: true, charset: 'utf8', legalComments: 'inline', sourcemap: false,
    write: false, logLevel: 'silent',
    plugins: [{
      name: 'standalone',
      setup(compiler) {
        compiler.onResolve({filter: /.*/}, () => ({
          errors: [{text: 'Imports are unsupported in standalone browser scripts'}],
        }));
      },
    }],
  });
  for (const warning of warnings) console.warn(warning.text);
  if (outputFiles.length !== 1) throw new Error('Expected one compiled JavaScript file');

  // Stage on the destination filesystem so a failed build preserves an existing file.
  await mkdir(dirname(destination), {recursive: true});
  const stage = await mkdtemp(join(dirname(destination), '.rust-htmx-ui-js-'));
  try {
    const staged = join(stage, 'script.js');
    await writeFile(staged, outputFiles[0].contents);
    await rename(staged, destination);
  } finally {
    await rm(stage, {recursive: true, force: true});
  }
}

try {
  await compile();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
