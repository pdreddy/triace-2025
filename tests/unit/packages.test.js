import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// The point of packages/ is that each one can be reused on its own. So a package may import only itself, Node's built-ins
// and the packages it lists as dependencies: never the apps (src/, functions/, scripts/) or a relative path out of its folder.
const root = new URL('../../packages/', import.meta.url).pathname;
const packages = fs.readdirSync(root).filter(name => fs.existsSync(path.join(root, name, 'package.json')));
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(js|jsx|mjs)$/.test(e.name) ? [path.join(dir, e.name)] : []));

test('there are packages to check', () => assert.ok(packages.length >= 2, packages.join(', ')));

for (const name of packages) {
  test(`packages/${name} imports only itself, Node built-ins and its declared dependencies`, () => {
    const dir = path.join(root, name), manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const allowed = new Set([manifest.name, ...Object.keys(manifest.dependencies || {}), ...Object.keys(manifest.peerDependencies || {})]);
    const problems = [];
    for (const file of walk(dir)) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1];
        if (spec.startsWith('node:')) continue;
        if (spec.startsWith('.')) { if (!path.resolve(path.dirname(file), spec).startsWith(dir + path.sep)) problems.push(`${path.relative(root, file)} reaches outside its package: ${spec}`); continue; }
        const pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
        if (!allowed.has(pkg)) problems.push(`${path.relative(root, file)} imports ${pkg}, which ${manifest.name} does not declare`);
      }
    }
    assert.deepEqual(problems, []);
  });
}
