import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFunctions } from '../../scripts/build-functions.mjs';

const read = file => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

// Firebase uploads only functions/, so code in packages/ must be inside the bundle that firebase.json deploys.
test('the functions bundle exports every callable and has no unresolved package import', async () => {
  const outfile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-')), 'index.js');
  const { metafile } = await buildFunctions({ outfile, metafile: true });
  const out = Object.values(metafile.outputs)[0];
  const callables = [...read('functions/index.js').matchAll(/^export const (\w+)/gm)].map(m => m[1]).sort();
  assert.ok(callables.length >= 30, 'the callables were found');
  assert.deepEqual([...out.exports].sort(), callables);
  assert.doesNotMatch(fs.readFileSync(outfile, 'utf8'), /@pprc\/core/, 'the package is bundled in, not imported');
  const leftover = out.imports.map(i => i.path).filter(p => !p.startsWith('node:') && !/^firebase-(admin|functions)(\/|$)/.test(p));
  assert.deepEqual(leftover, [], 'only Firebase packages and Node built-ins stay external');
  fs.rmSync(path.dirname(outfile), { recursive: true, force: true });
});

test('deploying builds the bundle first and runs it', () => {
  const firebase = JSON.parse(read('firebase.json')), fn = firebase.functions.find(f => f.codebase === 'traice');
  assert.deepEqual(fn.predeploy, ['node scripts/build-functions.mjs']);
  assert.equal(JSON.parse(read('functions/package.json')).main, 'dist/index.js');
  assert.match(read('.gitignore'), /^functions\/dist\/$/m, 'the generated bundle is not committed');
  const scripts = JSON.parse(read('package.json')).scripts;
  assert.match(scripts['test:rules'], /^npm run build:functions && /);
  assert.match(scripts.emulators, /^npm run build:functions && /);
});

// The ladder engine has its own ValidationError class; a refusal must still reach the player as a clear message, not as "internal".
test('the backend and the demo server recognise a rule refusal by its name, whichever package raised it', () => {
  assert.match(read('functions/index.js'), /error instanceof ValidationError \|\| error\?\.name === 'ValidationError'/);
  assert.match(read('scripts/demo-plugin.mjs'), /error instanceof ValidationError \|\| error\?\.name === 'ValidationError'/);
});
