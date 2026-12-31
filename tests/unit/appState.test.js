import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { mutateState, pgStore, StateConflict } from '@pprc/state/mutate.js';
import { loadAll } from '../../scripts/postgres/load.mjs';
import { splitState, loadAppState } from '../../scripts/postgres/state.mjs';

const fresh = async () => { const db = new PGlite(); await loadAll(db, { rows: {} }); return db; };
const add = n => (state, ctx) => ({ state: { ...state, count: (state.count || 0) + n }, result: { saw: state.count || 0, at: ctx.now } });

test('a first write creates the document at revision 1, later writes count up, and the operation sees the stored state', async () => {
  const db = await fresh(), store = pgStore(db);
  assert.deepEqual(await store.get('traice2_0'), { state: {}, revision: 0 });
  const a = await mutateState(store, 'traice2_0', add(2)), b = await mutateState(store, 'traice2_0', add(3));
  assert.deepEqual([a.revision, b.revision, b.result.saw], [1, 2, 2]);
  assert.deepEqual(await store.get('traice2_0'), { state: { count: 5 }, revision: 2 });
});

test('a competing save makes the operation run again on the newer state, like a Firebase transaction', async () => {
  const db = await fresh(), real = pgStore(db); await mutateState(real, 'k', add(1));
  let raced = false;
  const racing = { get: key => real.get(key), put: async (key, expected, state) => { if (!raced) { raced = true; await mutateState(real, key, add(10)); } return real.put(key, expected, state); } };
  const out = await mutateState(racing, 'k', add(1));
  assert.equal(out.attempts, 2);
  assert.deepEqual((await real.get('k')).state, { count: 12 });         // 1 + the competitor's 10 + ours 1: nothing lost
});

test('it gives up with a clear error when the document keeps changing', async () => {
  const db = await fresh(), real = pgStore(db), always = { get: k => real.get(k), put: async () => null };
  await assert.rejects(mutateState(always, 'k', add(1), { retries: 3 }), e => e instanceof StateConflict && /3 times/.test(e.message));
});

test('an operation that throws or aborts leaves the stored document alone, and cannot change it by mutating its copy', async () => {
  const db = await fresh(), store = pgStore(db); await mutateState(store, 'k', add(1));
  await assert.rejects(mutateState(store, 'k', state => { state.count = 99; throw new Error('rule broken'); }), /rule broken/);
  assert.deepEqual(await mutateState(store, 'k', state => { state.count = 99; }), { aborted: true });
  assert.deepEqual((await store.get('k')).state, { count: 1 });
});

test('put_state refuses a stale revision and a create over an existing document', async () => {
  const db = await fresh(), q = async (sql, p) => (await db.query(sql, p)).rows[0];
  assert.equal(Number((await q("select put_state('d', 0, '{\"a\":1}') r")).r), 1);
  assert.equal((await q("select put_state('d', 0, '{\"a\":2}') r")).r, null);
  assert.equal((await q("select put_state('d', 7, '{\"a\":2}') r")).r, null);
  assert.deepEqual((await q("select state from get_state('d')")).state, { a: 1 });
});

test('visitors get only the allowlisted parts of each document: private registrations, owner links and ladder accounts never come out', async () => {
  const db = await fresh(), store = pgStore(db);
  await mutateState(store, 'traice2_0', () => ({ state: { settings: { a: 1 }, fixtures: { f1: {} }, registrations: { t1: { phone: '555' } }, teamsByOwner: { u1: 't1' }, partnerPrivate: { p: 1 }, brandNewNode: { x: 1 } } }));
  await mutateState(store, 'traice2_0/ladder', () => ({ state: { index: { s: 1 }, public: { s: { players: {} } }, accounts: { u: { email: 'x' } }, private: { y: 1 } } }));
  const root = (await db.query("select public_state('traice2_0') p")).rows[0].p, ladder = (await db.query("select public_state('traice2_0/ladder') p")).rows[0].p;
  assert.deepEqual(Object.keys(root).sort(), ['fixtures', 'settings']);
  assert.deepEqual(Object.keys(ladder).sort(), ['index', 'public']);
  assert.deepEqual((await db.query("select public_state('nothing') p")).rows[0].p, {});
});

test('app_state is locked to the API (RLS on, no policies), and only the service role may call get_state and put_state', async () => {
  const db = await fresh();
  assert.equal((await db.query("select relrowsecurity r from pg_class where relname = 'app_state'")).rows[0].r, true);
  assert.equal((await db.query("select count(*)::int n from pg_policies where tablename = 'app_state'")).rows[0].n, 0);
  const sql = (await import('node:fs')).readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke all on function get_state\(text\), put_state\(text, bigint, jsonb\), write_pprc_nodes\(jsonb\), write_koc\(jsonb\), read_koc_private\(text\) from public/);
});

test('the Firebase tree splits into the root document and the ladder document; a rerun keeps live documents unless asked to replace them', async () => {
  const docs = splitState({ traice2_0: { settings: { a: 1 }, ladder: { public: {} }, registrations: {} }, pprcMaster: {} });
  assert.deepEqual(docs.map(d => d.key), ['traice2_0', 'traice2_0/ladder']);
  assert.ok(!('ladder' in docs[0].state) && 'registrations' in docs[0].state);
  assert.deepEqual(splitState({}), []);
  const db = await fresh();
  assert.deepEqual(await loadAppState(db, docs), { loaded: ['traice2_0', 'traice2_0/ladder'], kept: [] });
  await mutateState(pgStore(db), 'traice2_0', state => ({ state: { ...state, settings: { a: 'edited live' } } }));
  assert.deepEqual(await loadAppState(db, docs), { loaded: [], kept: ['traice2_0', 'traice2_0/ladder'] });
  assert.equal((await pgStore(db).get('traice2_0')).state.settings.a, 'edited live');
  assert.deepEqual((await loadAppState(db, docs, { replace: true })).loaded.length, 2);
  assert.equal((await pgStore(db).get('traice2_0')).state.settings.a, 1);
});

test('read_public returns PPRC nodes in the shape Firebase gives, at any depth, and refuses everything that is not PPRC data', async () => {
  const db = new PGlite(), master = { players: { p_a: { name: 'A', clubs: { koc: true } } }, ratingHistory: { p_a: { 2026: { k1: { after: 4.1 } } } }, playerList: { p_a: { name: 'A', overall: 4 } } };
  const raw = [...Object.entries(master).map(([k, value]) => ({ source: 'multiclub-890ea', path: `/pprcMaster/${k}`, value })), { source: 'multiclub-890ea', path: '/pprcClubs/koc', value: { seasons: { s3: { meta: { label: 'Season 3' } } } } },
    { source: 'po-bid', path: '/pprcMaster/players', value: { p_evil: {} } }, { source: 'multiclub-890ea', path: '/accounts/u1', value: { email: 'secret' } }];
  await loadAll(db, { rows: {}, raw });
  const read = async path => (await db.query('select read_public($1) v', [path])).rows[0].v;
  assert.deepEqual(await read('pprcMaster/players/p_a'), { name: 'A', clubs: { koc: true } });
  assert.deepEqual(await read('/pprcMaster/ratingHistory/p_a/2026'), { k1: { after: 4.1 } });
  assert.deepEqual(await read('pprcMaster/playerList'), { p_a: { name: 'A', overall: 4 } });
  assert.deepEqual(Object.keys(await read('pprcMaster')).sort(), ['playerList', 'players', 'ratingHistory']);    // the whole root, one key per child
  assert.equal(await read('pprcClubs/koc/seasons/s3/meta/label'), 'Season 3');
  assert.equal(await read('pprcMaster/players/p_missing'), null);
  assert.deepEqual(await read('pprcMaster/players'), { p_a: { name: 'A', clubs: { koc: true } } });             // only the multiclub source, never po-bid
  for (const bad of ['accounts/u1', 'traice2_0', '', '//', 'pprcMaster//players', 'users']) await assert.rejects(read(bad), /not a public path/, bad);
});

test('read_koc returns KOC season data like Firebase, prefers po-bid, and refuses accounts and everything else', async () => {
  const db = new PGlite(), raw = [
    { source: 'po-bid', path: '/koc_s3/teams', value: { t1: { name: 'Aces' } } }, { source: 'po-bid', path: '/koc_s3/matches', value: { m1: { week: 1 } } },
    { source: 'koc2-20fb8', path: '/koc_s3/teams', value: { t1: { name: 'OLD' } } }, { source: 'koc2-20fb8', path: '/KOC2DB/teams', value: { x: { name: 'Season 2' } } },
    { source: 'po-bid', path: '/masterPprcUsers/u1', value: { email: 'secret' } }];
  await loadAll(db, { rows: {}, raw });
  const read = async path => (await db.query('select read_koc($1) v', [path])).rows[0].v;
  assert.deepEqual(await read('koc_s3/teams'), { t1: { name: 'Aces' } });
  assert.equal(await read('/koc_s3/teams/t1/name'), 'Aces');
  assert.deepEqual(Object.keys(await read('koc_s3')).sort(), ['matches', 'teams']);
  assert.deepEqual(await read('KOC2DB/teams'), { x: { name: 'Season 2' } });
  assert.equal(await read('koc_s3/schedule'), null);
  for (const bad of ['masterPprcUsers/u1', 'masterPprcUsers', 'pprcMaster', '', 'koc_s3//teams', 'traice2_0']) await assert.rejects(read(bad), /not a KOC path/, bad);
});
