import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => readFileSync(path.join(root, name), 'utf8');

test('manifest declares compatibility with the DSH 0.4 prerelease line', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '1.5.2');
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.1');
});

test('client uses colon-separated associated remote service keys', () => {
  const client = read('client.js');
  assert.match(client, /ctx\.inject\(\['remote:speech'\]/);
  assert.match(client, /scope\.get\('remote:speech'\)/);
  assert.equal(/['"]remote\.speech['"]/.test(client), false);
});
