import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Every name the KOC screens import from firebase/* must exist in the Supabase stand-in, or the build with VITE_KOC_BACKEND=supabase breaks.
const FILES = { app: 'app', 'app-check': 'appCheck', auth: 'auth', database: 'database', functions: 'functions' };
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === 'supabaseCompat' ? [] : walk(path.join(dir, e.name))) : /\.(jsx?|tsx?)$/.test(e.name) ? [path.join(dir, e.name)] : []);
const exportsOf = file => {
  const src = fs.readFileSync(`koc/src/supabaseCompat/${file}.js`, 'utf8'), names = new Set();
  for (const m of src.matchAll(/export (?:const|function|async function|class) (\w+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export const \{([^}]*)\}/g)) m[1].split(',').forEach(n => names.add(n.trim()));
  return names;
};

test('the Supabase stand-ins for firebase/* provide everything the KOC screens import', () => {
  const needed = {};
  for (const file of walk('koc/src')) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from\s*'firebase\/([\w-]+)'/g))
      for (const name of m[1].split(',').map(n => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) (needed[m[2]] ||= new Map()).set(name, file);
  }
  assert.deepEqual(Object.keys(needed).sort(), Object.keys(FILES).sort(), 'a new firebase module needs a stand-in and a vite alias');
  for (const [module, names] of Object.entries(needed)) {
    const have = exportsOf(FILES[module]);
    for (const [name, file] of names) assert.ok(have.has(name), `firebase/${module} → ${name} (used in ${file}) is missing from supabaseCompat/${FILES[module]}.js`);
  }
});

test('vite aliases the same five modules, and only when VITE_KOC_BACKEND=supabase', () => {
  const config = fs.readFileSync('vite.config.js', 'utf8');
  for (const [module, file] of Object.entries(FILES)) assert.ok(config.includes(`['${module}', '${file}']`), module);
  assert.match(config, /VITE_KOC_BACKEND === 'supabase'/);
});

test('the wallet stand-in exports everything the three KOC services export', () => {
  const exported = file => new Set([...fs.readFileSync(file, 'utf8').matchAll(/export (?:async )?(?:const|function) (\w+)/g)].map(m => m[1]).concat([...fs.readFileSync(file, 'utf8').matchAll(/export \{([^}]*)\}/g)].flatMap(m => m[1].split(',').map(n => n.trim().split(/\s+as\s+/).pop()))));
  const have = exported('koc/src/supabaseCompat/wallet.js');
  for (const service of ['EconomyService', 'PredictionService', 'RewardsService']) for (const name of exported(`koc/src/services/${service}.jsx`)) assert.ok(have.has(name), `${service}.${name} is missing from supabaseCompat/wallet.js`);
});
