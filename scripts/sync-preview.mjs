// Keep the browser preview engine byte-for-byte equivalent to lib/animations.js.
// Run from any directory: node scripts/sync-preview.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const animations = readFileSync(path.join(root, 'lib/animations.js'), 'utf8')
  .replace(/^export /gm, '');
const indented = animations
  .split(/\r?\n/)
  .map(line => (line.length ? `    ${line}` : ''))
  .join('\n');
const block = [
  '    // BEGIN preview engine — generated from lib/animations.js. Keep in sync.',
  indented,
  '    function previewFrame(state, elapsedMs, visual) { return renderFrame(state, elapsedMs, visual); }',
  '    // END preview engine',
  '',
  '',
].join('\n');

const clientPath = path.join(root, 'client.js');
const original = readFileSync(clientPath, 'utf8');
const startMarker = '    // Keep these procedural frames in sync with lib/animations.js.';
let start = original.indexOf(startMarker);
if (start < 0) start = original.indexOf('    // BEGIN preview engine');
const endMarker = '    function makeClientId() {';
const end = original.indexOf(endMarker);
if (start < 0 || end < 0 || end <= start) throw new Error('Could not locate the generated preview engine block');
writeFileSync(clientPath, original.slice(0, start) + block + original.slice(end));
console.log(`synced preview engine (${indented.split('\n').length} animation lines) into client.js`);
