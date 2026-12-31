import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The PPRC logo (Prosper Premier Racquet Club) is the brand of every PPRC page. The original is docs/brand/pprc-logo.png.
const root = new URL('../../', import.meta.url), exists = f => fs.existsSync(new URL(f, root)), read = f => fs.readFileSync(new URL(f, root), 'utf8');

test('the logo files exist: the original, the full logo and the header emblem', () => {
  for (const f of ['docs/brand/pprc-logo.png', 'public/pprc-logo.webp', 'public/pprc-mark.webp']) assert.ok(exists(f), f);
});
test('the header shows the logo on every PPRC page and keeps the accessible name; TRAICE keeps its own brand', () => {
  const app = read('src/App.jsx');
  assert.match(app, /className="brand pprc" aria-label="PPRC Player Home"><img src="\/pprc-mark\.webp"/);
  assert.match(app, /className="brand" aria-label="Traice 2\.0 home"><img src="\/traice-tennis\.webp"/);
});
test('Player Home shows the full logo', () => assert.match(read('src/features/home/PlayerHome.jsx'), /src="\/pprc-logo\.webp"[^>]*alt="Prosper Premier Racquet Club"/));
test('the logo works offline: the service worker caches it up front', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /'\/pprc-mark\.webp'/); assert.match(sw, /'\/pprc-logo\.webp'/);
});
