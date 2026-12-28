import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (relativePath) => readFile(path.join(root, relativePath), 'utf8');
const manifest = JSON.parse(await read('package.json'));

test('the manifest is a self-contained DSH bundle', () => {
  assert.equal(manifest.name, '@local/dsh-meter');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.private, true);
  assert.equal(manifest.author, 'Qian-CH');
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.1');
});

test('the bundle row, client module ID, and manifest name agree', async () => {
  const [patch, client] = await Promise.all([read('cordis.patch.yml'), read('client.js')]);

  assert.ok(patch.includes(`name: '${manifest.name}'`));
  assert.ok(client.includes(`id: '${manifest.name}'`));
});

test('runtime, metadata, and distribution files declared by the manifest exist', async () => {
  const required = [
    'index.js',
    'client.js',
    'pricing.js',
    'holidays.js',
    'cordis.patch.yml',
    'icon.svg',
    'locale/en.json',
    'locale/zh.json',
    'README.md',
    'README.en.md',
    'LICENSE',
  ];

  for (const relativePath of required) {
    const contents = await read(relativePath);
    assert.ok(contents.length > 0, `${relativePath} should not be empty`);
  }
  for (const exported of ['./locale/*.json', './icon']) {
    assert.ok(Object.hasOwn(manifest.exports, exported), `missing export ${exported}`);
  }
});

test('plugin-list metadata is present in both supplied locales', async () => {
  for (const locale of ['en', 'zh']) {
    const metadata = JSON.parse(await read(`locale/${locale}.json`)).meta;
    assert.equal(metadata.title, 'DSH_Meter');
    assert.equal(typeof metadata.description, 'string');
    assert.ok(metadata.description.length > 0);
  }
});

test('the icon is a local SVG without scripts or external references', async () => {
  const icon = await read('icon.svg');

  assert.match(icon, /^<svg\b/);
  assert.match(icon, /viewBox="0 0 36 36"/);
  assert.doesNotMatch(icon, /<script\b|\son\w+=|(?:href|src)="https?:/i);
});
