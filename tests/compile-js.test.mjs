import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {link, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {createContext, runInContext} from 'node:vm';

const compiler = fileURLToPath(new URL('../scripts/compile-js.mjs', import.meta.url));

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'rust-htmx-ui-js-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const compile = (...args) => spawnSync(process.execPath, [compiler, ...args], {
    cwd: directory, encoding: 'utf8',
  });
  return {directory, compile};
}

test('writes deterministic ES2020 browser scripts with isolated explicit globals', async t => {
  const {directory, compile} = await fixture(t);
  const bytes = [
    '/*! @license MIT */',
    '// source only',
    'const value = 40;',
    'function answer() { return value + 2; }',
    'window.answer ??= answer;',
    '//# sourceMappingURL=private.map',
  ].join('\n');
  await writeFile(join(directory, 'app input.js'), bytes);
  await writeFile(join(directory, 'windows.js'), bytes.replaceAll('\n', '\r\n'));
  await writeFile(join(directory, 'other.js'), 'const value = 28; globalThis.other = value;');
  for (const [input, output] of [
    ['app input.js', 'dist/app.js'], ['windows.js', 'dist/windows.js'], ['other.js', 'dist/other.js'],
  ]) {
    const result = compile('--input', input, '--output', output);
    assert.equal(result.status, 0, result.stderr);
  }
  const first = await readFile(join(directory, 'dist/app.js'), 'utf8');
  await writeFile(join(directory, 'dist/app.js'), 'previous output');
  const replacement = compile('--input', 'app input.js', '--output', 'dist/app.js');
  assert.equal(replacement.status, 0, replacement.stderr);
  assert.equal(await readFile(join(directory, 'dist/app.js'), 'utf8'), first);
  assert.equal(first, await readFile(join(directory, 'dist/windows.js'), 'utf8'));
  assert.match(first, /@license MIT/);
  assert.doesNotMatch(first, /source only|sourceMappingURL|\?\?=|\r/);
  assert.deepEqual((await readdir(join(directory, 'dist'))).sort(), ['app.js', 'other.js', 'windows.js']);
  const browser = createContext({});
  const bindings = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letter => letter + '=0');
  runInContext('globalThis.window = globalThis; const value = "page", ' + bindings.join(',') + ';', browser);
  runInContext(first, browser);
  runInContext(await readFile(join(directory, 'dist/other.js'), 'utf8'), browser);
  assert.equal(browser.answer(), 42);
  assert.equal(browser.answer.name, 'answer');
  assert.equal(browser.other, 28);
  assert.deepEqual(Object.keys(browser).sort(), ['answer', 'other', 'window']);
  assert.equal(runInContext('value', browser), 'page');
});

test('rejects invalid and dependent scripts before replacing an existing output', async t => {
  const {directory, compile} = await fixture(t);
  const output = join(directory, 'app.js');
  await writeFile(output, 'previous output');
  await writeFile(join(directory, 'dependency.js'), 'globalThis.dependencyLoaded = true;');
  for (const [contents, diagnostic] of [
    ['const = 1;', /Build failed/],
    ['import "./dependency.js";', /Imports are unsupported/],
  ]) {
    await writeFile(join(directory, 'source.js'), contents);
    const result = compile('--input', 'source.js', '--output', output);
    assert.equal(result.status, 1);
    assert.match(result.stderr, diagnostic);
    assert.equal(await readFile(output, 'utf8'), 'previous output');
  }
  const hardlink = join(directory, 'same-file.js');
  await link(output, hardlink);
  for (const alias of [output, hardlink]) {
    const result = compile('--input', output, '--output', alias);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /different files/);
  }
  assert.equal(await readFile(output, 'utf8'), 'previous output');
});

test('reports usage before compiling when a path is missing', async t => {
  const {compile} = await fixture(t);
  const help = compile('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--input FILE --output FILE/);
  const missing = compile('--input', 'absent.js');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /--input FILE --output FILE/);
});
