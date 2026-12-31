import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { CALLABLES, CallableError } from '../../supabase/functions/_shared/callables.js';
import { runCallable } from '../../supabase/functions/_shared/dispatch.js';
import { pgStore } from '@pprc/state/mutate.js';
import { initialState, applyEarlyBird } from '@traice/core/tournament.js';
import { applyCreatePost } from '@traice/core/partners.js';

const source = fs.readFileSync(new URL('../../functions/index.js', import.meta.url), 'utf8');

// What functions/index.js does for each callable, read from the file itself: [auth, operation name, arguments after `state`].
const ARG = { 'request.data': 'data', 'request.auth.uid': 'uid', admin: 'admin', now: 'now', id: 'id' };
function firebaseCallables() {
  const found = {};
  for (const m of source.matchAll(/export const (\w+) = onCall\(options, async request => \{ (await requireAdmin\(request\)|requireAuth\(request\)); (?:const id = newId\(\); |const admin = await currentAdmin\(request\); )*return mutate\((?:state => |\(state, \{ now \}\) => )(apply\w+)\(state(?:, ([^)]*))?\)\); \}\);/g))
    found[m[1]] = { auth: m[2].startsWith('await') ? 'admin' : 'user', apply: m[3], args: m[4] ? m[4].split(', ').map(a => ARG[a] ?? `?${a}`) : [] };
  return found;
}

test('every simple mutate-style Cloud Function is in the Edge table, with the same caller rule, operation and arguments', () => {
  const firebase = firebaseCallables();
  assert.ok(Object.keys(firebase).length >= 22, `expected 22 or more one-line callables, found ${Object.keys(firebase)}`);
  for (const [name, f] of Object.entries(firebase)) {
    const e = CALLABLES[name];
    if (name === 'registerTeam') continue;
    assert.ok(e, `${name} is missing from the Edge table`);
    assert.deepEqual([e.auth, e.apply.name, e.args], [f.auth, f.apply, f.args], name);
  }
  for (const name of Object.keys(CALLABLES)) assert.ok(firebase[name], `${name} is in the Edge table but not a simple callable in functions/index.js`);
});

const fresh = async () => { const db = new PGlite(), store = pgStore(db); await db.exec(fs.readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8')); return { db, store }; };
const seed = async (store, state) => { const { revision } = await store.get('traice2_0'); await store.put('traice2_0', revision, state); };
const read = async store => (await store.get('traice2_0')).state;

test('an administrator-only callable refuses everyone else, and writes nothing', async () => {
  const { store } = await fresh(); await seed(store, initialState());
  const before = JSON.stringify(await read(store));
  await assert.rejects(runCallable('saveEarlyBird', {}, { uid: 'u1', admin: false }, store), { code: 'permission-denied' });
  await assert.rejects(runCallable('saveEarlyBird', {}, { uid: null }, store), { code: 'unauthenticated' });
  await assert.rejects(runCallable('nope', {}, { uid: 'u', admin: true }, store), { code: 'not-found' });
  await assert.rejects(runCallable('constructor', {}, { uid: 'u', admin: true }, store), { code: 'not-found' });
  assert.equal(JSON.stringify(await read(store)), before);
});

test('an administrator callable saves exactly the state and result the operation computes, and a rule violation becomes failed-precondition with nothing saved', async () => {
  const { store } = await fresh(), start = initialState(); await seed(store, start);
  const data = { enabled: true, opens: '2026-11-06', ends: '2026-11-13', surchargeUsd: 10 }, caller = { uid: 'admin1', admin: true };
  const expected = applyEarlyBird(structuredClone(start), data);                      // throws (failing the test) if this payload were invalid
  assert.deepEqual(await runCallable('saveEarlyBird', data, caller, store), expected.result);
  const saved = await read(store); assert.deepEqual(saved.earlyBird, expected.state.earlyBird);
  await assert.rejects(runCallable('saveEarlyBird', { enabled: true }, caller, store), err => err instanceof CallableError && err.code === 'failed-precondition' && /Invalid early-bird/.test(err.message));
  assert.deepEqual(await read(store), saved);
});

test('a signed-in person creates a partner post with the generated id and the request time', async () => {
  const { store } = await fresh(), start = initialState(); await seed(store, start);
  const data = { kind: 'player', firstName: 'Maya', singlesUtr: 625, doublesUtr: null, note: 'Free weekday evenings', whatsapp: '+15550102000' };
  const caller = { uid: 'player1', admin: false }, opts = { now: () => 1_700_000_000_000, id: () => '0123456789abcdef0123' };
  const expected = applyCreatePost(structuredClone(start), data, 'player1', 1_700_000_000_000, '0123456789abcdef0123');
  assert.deepEqual(await runCallable('createPartnerPost', data, caller, store, opts), expected.result);
  assert.deepEqual(await read(store), expected.state);
  assert.ok((await read(store)).partnerPosts['0123456789abcdef0123'], 'stored under the generated id');
});

test('a competing save is retried and not lost, and a document that keeps changing ends as aborted', async () => {
  const { store } = await fresh(); await seed(store, initialState());
  const data = { enabled: true, opens: '2026-11-06', ends: '2026-11-13', surchargeUsd: 10 }, admin = { uid: 'a', admin: true };
  let bumped = 0;
  const racing = { get: key => store.get(key), put: async (k, rev, s) => { if (bumped++ < 1) await seed(store, { ...initialState(), configRevision: 9 }); return store.put(k, rev, s); } };
  await runCallable('saveEarlyBird', data, admin, racing);
  const after = await read(store); assert.equal(after.configRevision, 9); assert.equal(after.earlyBird.surchargeUsd, 10);   // the competing edit survived, ours was applied on top
  await assert.rejects(runCallable('saveEarlyBird', data, admin, { get: key => store.get(key), put: async () => null }), { code: 'aborted' });
});

test('the HTTP layer speaks the callable envelope: result on success, a status and message on every failure, and never leaks internals', async () => {
  const { handle } = await import('../../supabase/functions/_shared/http.js');
  const { store } = await fresh(); await seed(store, initialState());
  const call = (path, init, who = { uid: 'admin1', admin: true }) => handle(new Request(`https://x.supabase.co/functions/v1/${path}`, init), { store, authenticate: async () => who });
  const post = body => ({ method: 'POST', body: JSON.stringify(body) });
  const ok = await call('saveEarlyBird', post({ data: { enabled: true, opens: '2026-11-06', ends: '2026-11-13', surchargeUsd: 10 } }));
  assert.equal(ok.status, 200); assert.equal((await ok.json()).result.earlyBird.surchargeUsd, 10);
  const bad = await call('saveEarlyBird', post({ data: { enabled: true } })); assert.equal(bad.status, 400); assert.equal((await bad.json()).error.status, 'failed-precondition');
  assert.equal((await call('saveEarlyBird', post({ data: {} }), { uid: 'p', admin: false })).status, 403);
  assert.equal((await call('saveEarlyBird', post({ data: {} }), { uid: null })).status, 401);
  assert.equal((await call('nope', post({}))).status, 404);
  assert.equal((await call('saveEarlyBird', { method: 'GET' })).status, 405);
  assert.equal((await call('saveEarlyBird', { method: 'POST', body: '{oops' })).status, 400);
  const crash = await handle(new Request('https://x/saveEarlyBird', post({ data: {} })), { store, authenticate: async () => { throw new Error('secret db password'); } });
  assert.equal(crash.status, 500); assert.ok(!(await crash.text()).includes('secret'));
});

test('the Edge bundle builds with every workspace package inlined, and the scheduler and CORS rules hold', async () => {
  const { buildEdge } = await import('../../scripts/build-edge.mjs'), os = await import('node:os'), path = await import('node:path');
  const out = path.join(os.tmpdir(), `edge-${process.pid}`, 'index.js');
  const { metafile } = await buildEdge({ outfile: out, metafile: true });
  const bundled = fs.readFileSync(out, 'utf8');
  assert.ok(!/from ['"]@(traice|ladder|pprc)\//.test(bundled), 'no workspace import left for Deno to fail on');
  assert.ok(/Deno\.serve/.test(bundled) && /npm:pg@8/.test(bundled));
  assert.ok(!Object.keys(metafile.inputs).some(f => /functions\/index\.js|firebase/.test(f)), 'the Edge bundle contains no Firebase code');
  const { withCronSecret } = await import('../../supabase/functions/_shared/auth.js'), { handle } = await import('../../supabase/functions/_shared/http.js');
  const as = async (secret, header) => withCronSecret(secret, async () => ({ uid: 'person' }))(new Request('https://x', { headers: header ? { 'x-cron-secret': header } : {} }));
  assert.deepEqual(await as('0123456789abcdef-secret', '0123456789abcdef-secret'), { uid: 'system', admin: false, system: true });
  for (const [secret, header] of [['0123456789abcdef-secret', 'wrong'], ['0123456789abcdef-secret', '0123456789abcdef-secreT'], ['short', 'short'], ['', ''], [undefined, 'x'], ['0123456789abcdef-secret', null]])
    assert.deepEqual(await as(secret, header), { uid: 'person' }, `${secret}/${header} is not the scheduler`);
  const options = await handle(new Request('https://x/api/saveEarlyBird', { method: 'OPTIONS' }), { store: {}, authenticate: async () => { throw new Error('not asked'); } });
  assert.equal(options.status, 204); assert.match(options.headers.get('access-control-allow-headers'), /authorization/);
  const refused = await handle(new Request('https://x/api/saveEarlyBird', { method: 'GET' }), { store: {}, authenticate: async () => ({}) });
  assert.equal(refused.headers.get('access-control-allow-origin'), '*');
});
