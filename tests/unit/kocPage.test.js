import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// KOC (koc/) is brought in as-is and mounted as its own page at /koc/, so its global CSS and service worker stay out of our pages.
const root = new URL('../../', import.meta.url), read = f => fs.readFileSync(new URL(f, root), 'utf8'), exists = f => fs.existsSync(new URL(f, root));

test('KOC is a second build entry with its own shell, and Netlify opens it for every /koc/ address', () => {
  assert.match(read('vite.config.js'), /koc: path\.resolve\('koc\/index\.html'\)/);
  assert.ok(exists('koc/index.html') && exists('koc/src/index.jsx'));
  const toml = read('netlify.toml');
  assert.ok(toml.indexOf('from = "/koc/*"') > -1 && toml.indexOf('from = "/koc/*"') < toml.indexOf('from = "/*"'), '/koc/* comes before the catch-all');
});
test('KOC runs under /koc: router base, own service worker scope, own manifest and assets', () => {
  const entry = read('koc/src/index.jsx');
  assert.match(entry, /basename="\/koc"/);
  assert.match(entry, /register\('\/koc\/sw\.js', \{ scope: '\/koc\/' \}\)/);
  const manifest = JSON.parse(read('public/koc/manifest.json'));
  assert.equal(manifest.start_url, '/koc/'); assert.equal(manifest.scope, '/koc/');
  assert.doesNotMatch(read('koc/index.html'), /(?:href|src)="\/(?:icon|logo|apple|manifest)/, 'no root-level asset links');
});
test('KOC database rules and functions are kept in koc/ and are not part of this repo\'s deploy', () => {
  assert.ok(exists('koc/database.rules.json') && exists('koc/functions/index.js'));
  const fb = read('firebase.json');
  assert.doesNotMatch(fb, /koc\//);
});
test('Player Home opens KOC with a plain link, not the in-app router', () => {
  assert.match(read('src/features/modules.js'), /id: 'koc', name: 'KOC', path: '\/koc\/', status: 'active', external: true/);
  assert.match(read('src/features/home/PlayerHome.jsx'), /external \? <a href=\{to\}/);
});
test('KOC wears the PPRC look: PPRC emblem in its header, a link back to All Formats, PPRC surfaces', () => {
  const header = read('koc/src/components/Header.jsx');
  assert.match(header, /src="\/pprc-mark\.webp"/);
  assert.match(header, /<a href="\/home"[^>]*aria-label="All Formats"/);
  assert.match(read('koc/src/index.jsx'), /07-pprc\.css/);
  assert.match(read('koc/src/styles/07-pprc.css'), /--paper:\s+#0e2033/);
});
