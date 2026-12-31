import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createRpc, createSupabaseReads, publicStateToApp, readPublic, valueAt, withSupabaseReads } from '../../src/services/supabaseReads.js';
import { rulesOf, DEFAULT_SEASON_NAME } from '@traice/core/tournament.js';
import { mutateState, pgStore } from '@pprc/state/mutate.js';
import { loadAll } from '../../scripts/postgres/load.mjs';

// A fake of Supabase's REST interface backed by real Postgres: POST /rest/v1/rpc/<fn> with JSON args calls the SQL function.
const supabaseOver = db => async (url, { body, headers }) => {
  const fn = url.split('/rpc/')[1], args = JSON.parse(body), names = Object.keys(args);
  assert.ok(headers.apikey && headers.Authorization.startsWith('Bearer '), 'sends the anon key');
  try { const { rows } = await db.query(`select ${fn}(${names.map((n, i) => `$${i + 1}`).join(', ')}) as v`, names.map(n => args[n])); return { ok: true, json: async () => rows[0].v }; }
  catch (error) { return { ok: false, status: /not a public/.test(error.message) ? 403 : 500 }; }
};
const setup = async () => {
  const db = new PGlite();
  await loadAll(db, { rows: {}, raw: [{ source: 'multiclub-890ea', path: '/pprcMaster/playerList', value: { p_a: { name: 'A', overall: 4 } } }] });
  await mutateState(pgStore(db), 'traice2_0', () => ({ state: { settings: { registrationEnabled: true }, tierConfig: { goat: {} }, configRevision: 3, tiers: { goat: { name: 'GOAT' } }, fixtures: { f1: { round: 1 } }, season1: { teams: { t: 1 } }, registrations: { t1: { phone: '555' } } } }));
  await mutateState(pgStore(db), 'traice2_0/ladder', () => ({ state: { index: { cur: 'y2026' }, public: { y2026: { players: { a: { name: 'A' } } } }, accounts: { u: { email: 'x' } } } }));
  return { db, rpc: createRpc({ url: 'https://x.supabase.co/', key: 'anon-key', fetchImpl: supabaseOver(db) }) };
};

test('PPRC reads come back in the shape Firebase gives, and private paths are refused', async () => {
  const { rpc } = await setup();
  assert.deepEqual(await readPublic(rpc, 'pprcMaster/playerList'), { p_a: { name: 'A', overall: 4 } });
  assert.equal(await readPublic(rpc, 'pprcMaster/players/p_none'), null);
  await assert.rejects(readPublic(rpc, 'traice2_0/registrations'), /not readable/);
});

test('the tournament state reaches the app in the same shape subscribePublic gives it from Firebase, with private data left out', async () => {
  const { rpc } = await setup();
  const app = publicStateToApp(await rpc('public_state', { p_key: 'traice2_0' }));
  assert.deepEqual(app.settings, { registrationEnabled: true }); assert.equal(app.configRevision, 3);
  assert.deepEqual(app.legacySeasons, { s1: { teams: { t: 1 } } });
  assert.deepEqual(app.fixtures, { f1: { round: 1 } }); assert.deepEqual(app.leagueRules, rulesOf({}));
  assert.deepEqual(app.season, { name: DEFAULT_SEASON_NAME }); assert.deepEqual([app.seasons, app.schedules, app.unavailable], [{}, {}, []]);
  assert.ok(!('registrations' in app) && app.earlyBird === undefined);
  const empty = publicStateToApp({});                                   // a database with nothing in it: the same defaults Firebase gives
  assert.deepEqual([empty.settings, empty.tierConfig, empty.configRevision, empty.tiers], [null, {}, 0, {}]);
});

test('subscribePublic and subscribeLadder deliver, skip unchanged data, and stop when unsubscribed', async () => {
  const { db, rpc } = await setup(), reads = createSupabaseReads({ rpc, intervalMs: 20 });
  const seen = []; const stopLadder = reads.subscribeLadder('public/y2026/players', v => seen.push(v));
  const state = []; const stop = reads.subscribePublic(v => state.push(v.configRevision));
  await new Promise(r => setTimeout(r, 120));
  assert.deepEqual(seen, [{ a: { name: 'A' } }]); assert.deepEqual(state, [3]);          // many polls, one delivery each: nothing changed
  await mutateState(pgStore(db), 'traice2_0', s => ({ state: { ...s, configRevision: 4 } }));
  await new Promise(r => setTimeout(r, 120));
  assert.deepEqual(state, [3, 4]);
  stop(); stopLadder(); await mutateState(pgStore(db), 'traice2_0', s => ({ state: { ...s, configRevision: 5 } }));
  await new Promise(r => setTimeout(r, 80)); assert.deepEqual(state, [3, 4]);
});

test('valueAt walks a ladder path and gives null where Firebase would', () => {
  const doc = { public: { y: { players: { a: 1 } } } };
  assert.deepEqual([valueAt(doc, 'public/y/players'), valueAt(doc, 'public/none/players'), valueAt(doc, 'index')], [{ a: 1 }, null, null]);
});

test('a failing read reaches the caller, nothing arrives after unsubscribing, and a missing Supabase setup says what to add', async () => {
  const errors = [], stop = createSupabaseReads({ rpc: async () => { throw new Error('down'); }, intervalMs: 1000 }).subscribePublic(() => {}, e => errors.push(e.message));
  await new Promise(r => setTimeout(r, 20)); assert.deepEqual(errors, ['down']); stop();
  const late = [], quick = createSupabaseReads({ rpc: async () => { throw new Error('late'); }, intervalMs: 1000 }).subscribePublic(() => {}, e => late.push(e.message)); quick();
  await new Promise(r => setTimeout(r, 20)); assert.deepEqual(late, []);
  assert.throws(() => createRpc({ url: '', key: '' }), /VITE_SUPABASE_URL/);
});

test('the flag swaps only the reads: sign-in and writes of the Firebase service are untouched', () => {
  const firebase = { subscribeAuth: 1, registerTeam: 2, subscribePublic: 'fb', subscribeLadder: 'fb', mode: 'Firebase' };
  const swapped = withSupabaseReads(firebase, { subscribePublic: 'sb', subscribeLadder: 'sb' });
  assert.deepEqual([swapped.subscribeAuth, swapped.registerTeam, swapped.subscribePublic, swapped.subscribeLadder], [1, 2, 'sb', 'sb']);
  assert.match(swapped.mode, /Supabase reads/);
  assert.match(fs.readFileSync(new URL('../../src/hooks/useTournament.jsx', import.meta.url), 'utf8'), /VITE_DATA_SOURCE !== 'supabase'\) return service/);
});

test('the header pill says Supabase when the reads come from Supabase, so nobody mistakes the trial for the live app', () => {
  assert.match(fs.readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8'), /\/Supabase reads\/\.test\(mode \|\| ''\) \? 'Supabase reads \(trial\)'/);
  assert.match(withSupabaseReads({ mode: 'Firebase' }, {}).mode, /Supabase reads/);
});
