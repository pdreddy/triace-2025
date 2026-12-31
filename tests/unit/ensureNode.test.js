import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// scripts/ensure-node.sh is run with fake `node` and `brew` programs, so no real Node or Homebrew is touched.
const root = new URL('..', import.meta.url).pathname.replace(/tests\/$/, '');
const stub = (dir, name, body) => { fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, name); fs.writeFileSync(file, `#!/bin/sh\n${body}\n`); fs.chmodSync(file, 0o755); };
const fakeNode = (dir, version) => stub(dir, 'node', `[ "$1" = "--version" ] && echo ${version}`);

function run(setup) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-node-'));
  const bin = path.join(tmp, 'bin'), extra = setup(tmp, bin) || {};
  const result = spawnSync('/bin/bash', ['-c', '. scripts/ensure-node.sh && echo "READY $(node --version)"'], { cwd: root, encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, ...extra } });
  fs.rmSync(tmp, { recursive: true, force: true });
  return { code: result.status, out: result.stdout + result.stderr };
}

test('Node 24.12 or newer passes silently', () => {
  for (const version of ['v24.12.0', 'v24.13.1', 'v24.30.0']) {
    const r = run((tmp, bin) => fakeNode(bin, version));
    assert.equal(r.code, 0, version); assert.match(r.out, new RegExp(`READY ${version}`)); assert.doesNotMatch(r.out, /Setting it up/);
  }
});

test('an older 24.x (24.3.0, the case on your Mac) or another major is refused with what to do when nothing can fix it', () => {
  for (const version of ['v24.3.0', 'v24.11.9', 'v22.24.0', 'v25.0.0']) {
    const r = run((tmp, bin) => fakeNode(bin, version));
    assert.equal(r.code, 1, version); assert.match(r.out, /nodejs\.org/); assert.doesNotMatch(r.out, /READY/);
  }
});

test('with Homebrew it installs node@24, puts it first on the path and carries on', () => {
  const r = run((tmp, bin) => {
    fakeNode(bin, 'v24.3.0');
    const keg = path.join(tmp, 'keg');
    stub(bin, 'brew', `case "$1" in install) mkdir -p "${keg}/bin"; printf '#!/bin/sh\\n[ "$1" = "--version" ] && echo v24.14.0\\n' > "${keg}/bin/node"; chmod +x "${keg}/bin/node";; --prefix) echo "${keg}";; esac`);
  });
  assert.equal(r.code, 0, r.out); assert.match(r.out, /using Homebrew/); assert.match(r.out, /READY v24\.14\.0/);
});

test('with nvm it installs and uses Node 24', () => {
  const r = run((tmp, bin) => {
    fakeNode(bin, 'v24.3.0');
    const nvm = path.join(tmp, '.nvm'); fs.mkdirSync(nvm, { recursive: true });
    const fresh = path.join(tmp, 'fresh');
    fs.writeFileSync(path.join(nvm, 'nvm.sh'), `nvm() { case "$1" in install) mkdir -p "${fresh}"; printf '#!/bin/sh\\n[ "$1" = "--version" ] && echo v24.15.0\\n' > "${fresh}/node"; chmod +x "${fresh}/node";; use) PATH="${fresh}:$PATH";; esac; }\n`);
  });
  assert.equal(r.code, 0, r.out); assert.match(r.out, /using nvm/); assert.match(r.out, /READY v24\.15\.0/);
});
