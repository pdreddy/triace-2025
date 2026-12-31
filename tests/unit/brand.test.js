import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The PPRC logo (Prosper Premier Racquet Club) is the brand of every PPRC page. The original is docs/brand/pprc-logo.png.
const root = new URL('../../', import.meta.url), exists = f => fs.existsSync(new URL(f, root)), read = f => fs.readFileSync(new URL(f, root), 'utf8');

test('the logo files exist: the original, the full logo and the header emblem', () => {
  for (const f of ['docs/brand/pprc-logo.png', 'public/pprc-logo.webp', 'public/pprc-mark.webp']) assert.ok(exists(f), f);
});
test('the header shows the logo on every PPRC page and keeps the accessible name; TRAICE keeps its own brand', () => {
  const app = read('src/shell/AppHeader.jsx');
  assert.match(app, /className="brand pprc" aria-label="PPRC Player Home"><img src="\/pprc-mark\.webp"/);
  assert.match(app, /className="brand" aria-label="Traice 2\.0 home"><img src="\/traice-tennis\.webp"/);
});
test('Player Home uses the two-logo season court', () => {
  assert.match(read('src/features/home/PlayerHome.jsx'), /<Court \/>/);
  for (const file of ['triace-logo.png','pprc-logo.webp']) assert.ok(read('triace/web/components/Court.jsx').includes('/' + file));
});
test('the logo works offline: the service worker caches it up front', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /'\/pprc-mark\.webp'/); assert.match(sw, /'\/pprc-logo\.webp'/);
});

test('the browser tab and the installed app use the PPRC icons, with a separate maskable artwork', () => {
  assert.match(read('index.html'), /<link rel="icon" type="image\/png" href="\/icon-192\.png">/);
  assert.match(read('index.html'), /<link rel="apple-touch-icon" href="\/icon-192\.png">/);
  const icons = JSON.parse(read('public/manifest.webmanifest')).icons;
  for (const [purpose, sizes, file] of [['any', '192x192', 'icon-192.png'], ['any', '512x512', 'icon-512.png'], ['maskable', '192x192', 'icon-maskable-192.png'], ['maskable', '512x512', 'icon-maskable-512.png']]) {
    assert.ok(icons.some(i => i.purpose === purpose && i.sizes === sizes && i.src === `/${file}`), `${purpose} ${sizes}`);
    assert.ok(exists(`public/${file}`), file);
  }
  assert.notDeepEqual(fs.readFileSync(new URL('public/icon-512.png', root)), fs.readFileSync(new URL('public/icon-maskable-512.png', root)), 'the maskable icon is its own artwork');
});
