import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// The ladder screens (packages/ladder-web) get everything from the app through the host contract. A screen outside the
// host, or one that asks for something the app does not provide, shows as a blank page that a build cannot catch.
const repo = new URL('../../', import.meta.url).pathname, read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const screens = fs.readdirSync(path.join(repo, 'packages/ladder-web/src')).filter(f => /\.jsx?$/.test(f));

test('every key a screen takes from useLadderHost() is provided by the app host', () => {
  const provided = read('src/features/AppLadderHost.jsx').match(/const host = useMemo\(\(\) => \(\{([^}]*)\}\)/)[1].split(',').map(k => k.trim().split(':')[0].trim());
  const asked = new Set();
  for (const file of screens) {
    for (const m of read(`packages/ladder-web/src/${file}`).matchAll(/\{((?:[^{}]|\{[^{}]*\})*)\}\s*=\s*useLadderHost\(\)/g)) {
      for (const part of m[1].replace(/\{[^{}]*\}/g, '').split(',')) { const key = part.trim().split(':')[0].trim(); if (key) asked.add(key); }
    }
  }
  assert.ok(asked.size >= 4, [...asked].join(', '));
  for (const key of asked) assert.ok(provided.includes(key), `${key} is used by a ladder screen but AppLadderHost does not provide it (it provides ${provided.join(', ')})`);
});

test('the app wraps the ladder routes and Ladder 2026 in the host', () => {
  const app = read('src/App.jsx');
  assert.match(app, /<AppLadderHost><LadderProvider><Outlet \/><\/LadderProvider><\/AppLadderHost>/);
  assert.match(app, /<AppLadderHost><Ladder2026 \/><\/AppLadderHost>/);
});

test('the ladder screens import nothing from the app', () => {
  for (const file of screens) assert.doesNotMatch(read(`packages/ladder-web/src/${file}`), /from '(\.\.\/)+(hooks|services|components|pages|config|data)\b/, file);
});
