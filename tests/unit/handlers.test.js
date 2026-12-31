import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { runCallable } from '../../supabase/functions/_shared/dispatch.js';
import { CallableError } from '../../supabase/functions/_shared/callables.js';
import { AccountError, supabaseAuthAdmin, uidOf } from '../../supabase/functions/_shared/authAdmin.js';
import { pgStore } from '@pprc/state/mutate.js';
import { initialState } from '@traice/core/tournament.js';

// An in-memory Supabase Auth: the same interface as supabaseAuthAdmin, with the rules that matter (unique emails, ids, app_metadata).
function memoryAuth(users = []) {
  let n = 0; const api = { users,
    async list() { return structuredClone(api.users); },
    async create({ email, password, legacyUid, admin = false, displayName }) {
      if (api.users.some(u => u.email === email)) throw new AccountError('email-exists', 'taken');
      const user = { id: `uuid-${++n}`, email, password, app_metadata: { ...(legacyUid ? { legacy_uid: legacyUid } : {}), ...(admin ? { admin: true } : {}) }, user_metadata: { displayName }, created_at: '2026-01-01T00:00:00Z', sessions: 1 };
      api.users.push(user); return structuredClone(user);
    },
    async findByUid(uid) { return structuredClone(api.users.find(u => uidOf(u) === uid) ?? null); },
    async setPassword(id, password) { api.users.find(u => u.id === id).password = password; },
    async setAdmin(id, admin) { api.users.find(u => u.id === id).app_metadata.admin = admin; },
    async setRoles(id, roles) { Object.assign(api.users.find(u => u.id === id).app_metadata, { roles, admin: roles.includes('admin') }); },
    async remove(id) { api.users = api.users.filter(u => u.id !== id); },
    async endSessions(id) { api.users.find(u => u.id === id).sessions = 0; } };
  return api;
}
const fresh = async (state = initialState()) => {
  const db = new PGlite(), store = pgStore(db); await db.exec(fs.readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8'));
  if (state) await store.put('traice2_0', 0, state);
  return { db, store };
};
const registration = teamId => ({ teamId, whatsappPhone: '+15550000001', ace1Phone: '+15550000002', ace2Phone: '+15550000003', captain: { firstName: 'Arjun', lastName: 'Rana', singlesUtr: 600, doublesUtr: null }, ace1: { fullName: 'Arjun Rana', singlesUtr: 600, doublesUtr: null }, ace2: { fullName: 'Raj Mehta', singlesUtr: 600, doublesUtr: null }, selectedTier: 'higher', consent: true, rulesAccepted: true });
const admin = { uid: 'admin1', admin: true }, person = { uid: 'u1', admin: false };
const code = promise => promise.then(() => 'ok', e => e.code);

test('healthCheck is open to anyone; bootstrap sets an empty tournament up once and never writes again', async () => {
  const { store } = await fresh(null);
  assert.deepEqual(await runCallable('healthCheck', {}, { uid: null }, store), { ok: true, service: 'traice' });
  assert.deepEqual(await runCallable('bootstrapTournament', {}, { uid: null }, store), { created: true });
  const rev = (await store.get('traice2_0')).revision; assert.ok((await store.get('traice2_0')).state.settings);
  assert.deepEqual(await runCallable('bootstrapTournament', {}, { uid: null }, store), { created: false });
  assert.equal((await store.get('traice2_0')).revision, rev, 'a public call on a set-up tournament does not touch the document');
});

test('every administrator-only handler refuses a plain user and a signed-out visitor before doing anything', async () => {
  const { store } = await fresh(), env = { authAdmin: memoryAuth(), takeBackup: async () => ({}), readPublic: async () => null };
  for (const name of ['importSeason1', 'groupRosterDrafts', 'resetCaptainLogin', 'listAdmins', 'createAdmin', 'resetAdminPassword', 'removeAdmin', 'backupNow']) {
    assert.equal(await code(runCallable(name, {}, person, store, { env })), 'permission-denied', name);
    assert.equal(await code(runCallable(name, {}, { uid: null }, store, { env })), 'unauthenticated', name);
  }
  assert.equal(await code(runCallable('ladderSweep', {}, admin, store, { env })), 'permission-denied', 'even an admin cannot call the scheduler job');
  assert.equal(await code(runCallable('ladderSweep', {}, { uid: null }, store, { env })), 'permission-denied');
});

test('registering a team creates the captain login with the derived uid and returns it once; repeating the request does not make a second account', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth(), env = { authAdmin };
  const data = registration('team_0123456789abcdef');
  const first = await runCallable('registerTeam', data, person, store, { env });
  assert.equal(first.created, true); assert.match(first.login.username, /^[a-z]{7}\d*$/); assert.match(first.login.password, /^[a-z]{6}\d{4}$/);
  const [account] = authAdmin.users; assert.equal(account.app_metadata.legacy_uid, 'cap_team_0123456789abcdef'); assert.equal(account.email, `${first.login.username}@captain.traice.local`);
  const again = await runCallable('registerTeam', data, person, store, { env });
  assert.equal(authAdmin.users.length, 1); assert.equal(again.login, undefined);
  assert.equal(await code(runCallable('registerTeam', { ...data, teamId: 'short' }, person, store, { env })), 'failed-precondition');
});

test('a registration the rules refuse leaves no account behind', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth();
  assert.equal(await code(runCallable('registerTeam', { teamId: 'team_0123456789abcdef', captain: { firstName: 'A', lastName: 'B' } }, person, store, { env: { authAdmin } })), 'failed-precondition');
  assert.equal(authAdmin.users.length, 0);
});

test('an administrator can create, list, reset and remove administrators, but never remove themself or the last one', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth(), env = { authAdmin };
  authAdmin.users.push({ id: 'uuid-0', email: 'boss@traice.local', app_metadata: { admin: true, legacy_uid: 'fbBoss' }, created_at: '2025-01-01T00:00:00Z' });
  const boss = { uid: 'fbBoss', admin: true };
  const made = await runCallable('createAdmin', { username: 'Sam_Lee' }, boss, store, { env });
  assert.equal(made.username, 'sam_lee'); assert.match(made.password, /^[a-z2-9]{12}$/);
  assert.equal(await code(runCallable('createAdmin', { username: 'sam_lee' }, boss, store, { env })), 'failed-precondition');
  assert.equal(await code(runCallable('createAdmin', { username: 'x' }, boss, store, { env })), 'failed-precondition');
  const listed = (await runCallable('listAdmins', {}, boss, store, { env })).admins;
  assert.deepEqual(listed.map(a => [a.username, a.you]), [['boss', true], ['sam_lee', false]]); assert.ok(listed.every(a => !('id' in a) && !('password' in a)));
  const reset = await runCallable('resetAdminPassword', { uid: made.uid }, boss, store, { env });
  assert.notEqual(reset.password, made.password); assert.equal(authAdmin.users.find(u => u.email === 'sam_lee@traice.local').password, reset.password);
  assert.equal(await code(runCallable('removeAdmin', { uid: 'fbBoss' }, boss, store, { env })), 'failed-precondition');      // yourself
  assert.deepEqual(await runCallable('removeAdmin', { uid: made.uid }, boss, store, { env }), { uid: made.uid });
  assert.equal(authAdmin.users.find(u => u.email === 'sam_lee@traice.local').app_metadata.admin, false);
  assert.equal(authAdmin.users.find(u => u.email === 'sam_lee@traice.local').sessions, 0);
  assert.equal(await code(runCallable('removeAdmin', { uid: made.uid }, boss, store, { env })), 'failed-precondition');     // no longer one
  assert.equal(await code(runCallable('resetAdminPassword', { uid: 'nobody' }, boss, store, { env })), 'not-found');
  assert.equal(await code(runCallable('resetAdminPassword', {}, boss, store, { env })), 'invalid-argument');
});

test('Season 1 imports, can be re-imported, and never overwrites other data', async () => {
  const { bundledSeason1 } = await import('../../src/data/seasons.js'), season = JSON.parse(JSON.stringify(bundledSeason1()));
  const { store } = await fresh();
  assert.deepEqual(await runCallable('importSeason1', { season }, admin, store), { path: 'season1' });
  assert.deepEqual((await store.get('traice2_0')).state.season1, season);
  assert.deepEqual(await runCallable('importSeason1', { season }, admin, store), { path: 'season1' });
  assert.equal(await code(runCallable('importSeason1', { season: { id: 's9' } }, admin, store)), 'failed-precondition');
  const other = await fresh({ ...initialState(), season1: { something: 'else' } });
  assert.equal(await code(runCallable('importSeason1', { season }, admin, other.store)), 'failed-precondition');
  assert.deepEqual((await other.store.get('traice2_0')).state.season1, { something: 'else' });
});

test('withdrawing a team removes its captain login; an administrator can reset a captain login, or create one for a team that has none', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth(), env = { authAdmin }, teamId = 'team_0123456789abcdef';
  const { login } = await runCallable('registerTeam', registration(teamId), person, store, { env });
  const before = authAdmin.users[0].password;
  const reset = await runCallable('resetCaptainLogin', { teamId }, admin, store, { env });
  assert.equal(reset.username, login.username); assert.notEqual(reset.password, before); assert.equal(authAdmin.users[0].password, reset.password); assert.equal(authAdmin.users[0].sessions, 0);
  assert.equal(await code(runCallable('resetCaptainLogin', { teamId: 'team_missing_00000000' }, admin, store, { env })), 'not-found');
  assert.equal(await code(runCallable('resetCaptainLogin', { teamId: 'x' }, admin, store, { env })), 'invalid-argument');
  authAdmin.users.length = 0;                                                       // the login was lost: reset makes a new one and records it
  const made = await runCallable('resetCaptainLogin', { teamId }, admin, store, { env });
  assert.equal(authAdmin.users.length, 1); assert.equal(authAdmin.users[0].app_metadata.legacy_uid, `cap_${teamId}`);
  assert.equal((await store.get('traice2_0')).state.registrations[teamId].captainUsername, made.username);
  assert.equal(await code(runCallable('withdrawTeam', { teamId }, { uid: 'stranger', admin: false }, store, { env })), 'failed-precondition');   // a rule refusal, as in Firebase
  assert.equal(authAdmin.users.length, 1, 'a refused withdrawal keeps the login');
  await runCallable('withdrawTeam', { teamId }, admin, store, { env });
  assert.equal(authAdmin.users.length, 0); assert.equal((await store.get('traice2_0')).state.registrations?.[teamId], undefined);
});

test('ladder: players need a real account, organizer facts come from PPRC not from the browser, and the scheduler sweeps only active seasons', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth([{ id: 'uuid-9', email: 'maya@player.traice.local', app_metadata: { legacy_uid: 'lu1' } }]);
  const pprc = { 'pprcMaster/players/px': { name: 'Maya Rao', seed: { singles: 6.5 } }, 'pprcMaster/players/py': { name: 'Sam Lee', seed: { singles: 5 } }, 'pprcMaster/players/pr': { name: 'Gone', retired: true }, 'pprcMaster/ratings/px': { wins: 2 } };
  const env = { authAdmin, readPublic: async path => pprc[path] ?? null }, ladderOf = async () => (await store.get('traice2_0/ladder')).state;
  assert.equal(await code(runCallable('ladderAction', { action: 'createSeason' }, { ...admin, anonymous: true }, store, { env })), 'permission-denied');
  assert.equal(await code(runCallable('ladderAction', { action: 'enroll', playerId: 'px' }, person, store, { env })), 'permission-denied');
  await runCallable('ladderAction', { seasonId: 's1', action: 'createSeason', name: 'Test season', reason: 'test season' }, admin, store, { env });
  await runCallable('ladderAction', { seasonId: 's1', action: 'enroll', playerId: 'px', name: 'FORGED', utr: 16, verified: false, reason: 'test roster' }, admin, store, { env });
  const enrolled = (await ladderOf()).public.s1.players.px; assert.equal(enrolled.name, 'Maya Rao'); assert.equal(enrolled.utr, 6.5);
  await runCallable('ladderAction', { seasonId: 's1', action: 'enroll', playerId: 'py', reason: 'test roster' }, admin, store, { env });
  assert.equal(await code(runCallable('ladderAction', { seasonId: 's1', action: 'enroll', playerId: 'pr', reason: 'x' }, admin, store, { env })), 'failed-precondition');
  assert.equal(await code(runCallable('ladderAction', { seasonId: 's1', action: 'enroll', playerId: '__proto__', reason: 'x' }, admin, store, { env })), 'invalid-argument');
  assert.equal(await code(runCallable('ladderAction', { seasonId: 's1', action: 'link', uid: 'ghost', playerId: 'px', reason: 'verified in person' }, admin, store, { env })), 'failed-precondition');
  await runCallable('ladderAction', { seasonId: 's1', action: 'link', uid: 'lu1', playerId: 'px', reason: 'verified in person' }, admin, store, { env });
  assert.equal((await ladderOf()).accounts.lu1, 'px');
  const ids = (() => { let n = 0; return () => `id${++n}`; })();
  assert.deepEqual(await runCallable('ladderSweep', {}, { uid: 'system', system: true }, store, { env, id: ids }), { swept: [] });          // still a draft
  await runCallable('ladderAction', { seasonId: 's1', action: 'setStatus', status: 'active', reason: 'open season' }, admin, store, { env });
  assert.deepEqual(await runCallable('ladderSweep', {}, { uid: 'system', system: true }, store, { env, id: ids }), { swept: ['s1'] });
});

test('the backup snapshots every live document, keeps the newest 80, and refuses when there is nothing', async () => {
  const { db, store } = await fresh(); const take = async () => (await db.query('select take_backup() v')).rows[0].v;
  await store.put('traice2_0/ladder', 0, { index: {} });
  const first = await take(); assert.equal(first.documents, 2);
  for (let i = 0; i < 85; i++) await take();
  assert.equal(Number((await db.query('select count(*) c from app_state_backups')).rows[0].c), 80);
  const empty = new PGlite(); await empty.exec(fs.readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8'));
  await assert.rejects(empty.query('select take_backup()'), /nothing to back up/);
  assert.equal((await db.query("select relrowsecurity r from pg_class where relname = 'app_state_backups'")).rows[0].r, true, 'snapshots are not readable through the public API');
});

test('the Supabase Auth admin client sends the service key, pages through users, and reports a taken name distinctly', async () => {
  const sent = [], fetchImpl = async (url, init = {}) => { sent.push({ url, method: init.method ?? 'GET', auth: init.headers.Authorization, body: init.body && JSON.parse(init.body) });
    if (url.includes('/users?page=1')) return { ok: true, status: 200, json: async () => ({ users: Array.from({ length: 1000 }, (_, i) => ({ id: `a${i}` })) }) };
    if (url.includes('/users?page=2')) return { ok: true, status: 200, json: async () => ({ users: [{ id: 'z', app_metadata: { legacy_uid: 'cap_x' } }] }) };
    if (init.method === 'POST' && JSON.parse(init.body).email === 'taken@x') { const body = '{"msg":"A user with this email address has already been registered"}'; return { ok: false, status: 422, text: async () => body, clone() { return this; } }; }
    return { ok: true, status: 200, json: async () => ({ id: 'new' }), clone() { return this; }, text: async () => '' }; };
  const api = supabaseAuthAdmin({ url: 'https://abc.supabase.co/', serviceKey: 'SERVICE', fetchImpl });
  assert.equal((await api.findByUid('cap_x')).id, 'z'); assert.equal((await api.list()).length, 1001);
  assert.ok(sent.every(s => s.url.startsWith('https://abc.supabase.co/auth/v1/admin/') && s.auth === 'Bearer SERVICE'));
  await assert.rejects(api.create({ email: 'taken@x', password: 'p' }), { code: 'email-exists' });
  await api.create({ email: 'a@x', password: 'p', legacyUid: 'cap_y', admin: true });
  assert.deepEqual(sent.at(-1).body.app_metadata, { legacy_uid: 'cap_y', admin: true }); assert.equal(sent.at(-1).body.email_confirm, true);
  await api.setAdmin('z', false); assert.deepEqual(sent.at(-1).body, { app_metadata: { admin: false } }); assert.equal(sent.at(-1).method, 'PUT');
  await api.endSessions('z');   // best effort: never throws
  assert.deepEqual(supabaseAuthAdmin({ url: 'https://x', serviceKey: 'k', fetchImpl: async () => { throw new Error('net'); } }).endSessions('z') instanceof Promise, true);
});

test('the readPrivate endpoint returns only what the caller may see, through the same dispatcher', async () => {
  const { store } = await fresh(), env = { authAdmin: memoryAuth() }, teamId = 'team_0123456789abcdef';
  await runCallable('registerTeam', registration(teamId), person, store, { env });
  const owner = { uid: 'u1', admin: false }, read = (path, who) => runCallable('readPrivate', { path }, who, store, { env });
  assert.equal((await read(`registrations/${teamId}`, owner)).value.captain.firstName, 'Arjun');
  assert.equal(await code(read(`registrations/${teamId}`, { uid: 'someone-else' })), 'permission-denied');
  assert.equal(await code(read('registrations', owner)), 'permission-denied');
  assert.ok((await read('registrations', admin)).value[teamId]);
  assert.equal(await code(read('registrations', { uid: null })), 'unauthenticated');
});


test('syncPprcUtr updates a UTR, adds a new full-name player, re-rates, and refuses bad input, strangers and an empty list', async () => {
  const { db, store } = await fresh();
  const node = (path, value) => db.query('insert into raw.firebase_nodes (source, path, value) values ($1, $2, $3::jsonb)', ['multiclub-890ea', path, JSON.stringify(value)]);
  const player = (id, name, s, d) => ({ name, nameKey: name.toLowerCase(), clubs: {}, seed: { singles: s, doubles: d } });
  const env = { readPublic: async path => (await db.query('select read_public($1) v', [path])).rows[0].v, writePprc: async nodes => (await db.query('select write_pprc_nodes($1::jsonb) v', [JSON.stringify(nodes)])).rows[0].v };
  const boss = { uid: 'admin-1', admin: true }, now = () => 1700000000000;
  const call = (data, who = boss) => runCallable('syncPprcUtr', data, who, store, { env, now });
  assert.equal(await code(call({ updates: [{ id: 'p_asha_rao', name: 'Asha Rao', singles: 7, doubles: 7 }] })), 'failed-precondition', 'nothing imported yet');
  await node('/pprcMaster/players', { p_asha_rao: player('p_asha_rao', 'Asha Rao', 6, 6) });
  await node('/pprcMaster/nameIndex', { 'asha rao': 'p_asha_rao' });
  await node('/pprcClubs/koc', { seasons: {} });
  const summary = await call({ updates: [{ id: 'p_asha_rao', name: 'Asha Rao', singles: 7.25, doubles: 6.5 }, { id: null, name: 'Ben Carter', singles: 5, doubles: null }] });
  assert.equal(summary.updated, 1); assert.equal(summary.created, 1);
  const master = await env.readPublic('pprcMaster');
  assert.equal(master.players.p_asha_rao.seed.singles, 7.25);
  assert.equal(master.players.p_asha_rao.seedSource, 'upload');
  const newId = master.nameIndex['ben carter']; assert.ok(newId && master.players[newId], 'the new player is listed and indexed');
  assert.deepEqual(master.players[newId].seed, { singles: 5, doubles: 5 });
  assert.equal(master.utrHistory.p_asha_rao[now()].singles, 7.25);
  assert.ok(master.ratings.p_asha_rao && master.ratings[newId], 'everyone is re-rated');
  assert.equal(await code(call({ updates: [{ id: 'p_asha_rao', name: 'Asha Rao', singles: 99 }] })), 'invalid-argument');
  assert.equal(await code(call({ updates: [] })), 'invalid-argument');
  assert.equal(await code(call({ updates: [{ id: 'p_nobody_here', name: 'X', singles: 6 }] })), 'failed-precondition');
  assert.equal(await code(call({ updates: [{ id: 'p_asha_rao', name: 'Asha Rao', singles: 6 }] }, { uid: 'u', admin: false })), 'permission-denied');
});

test('an administrator sets roles; admin rights follow the same removal rules; nobody else may', async () => {
  const { store } = await fresh(); const authAdmin = memoryAuth(), env = { authAdmin };
  authAdmin.users.push({ id: 'uuid-0', email: 'boss@traice.local', app_metadata: { admin: true, legacy_uid: 'fbBoss' }, created_at: '2025-01-01T00:00:00Z' },
    { id: 'uuid-9', email: 'maya@player.traice.local', app_metadata: {}, created_at: '2025-01-01T00:00:00Z' });
  const boss = { uid: 'fbBoss', admin: true };
  assert.deepEqual(await runCallable('setRoles', { uid: 'uuid-9', roles: ['organiser:ladder', 'player', 'player'] }, boss, store, { env }), { uid: 'uuid-9', roles: ['organiser:ladder', 'player'] });
  assert.deepEqual(authAdmin.users[1].app_metadata, { roles: ['organiser:ladder', 'player'], admin: false });
  assert.equal(await code(runCallable('setRoles', { uid: 'uuid-9', roles: ['superuser'] }, boss, store, { env })), 'failed-precondition');
  assert.equal(await code(runCallable('setRoles', { uid: 'nobody', roles: [] }, boss, store, { env })), 'not-found');
  assert.equal(await code(runCallable('setRoles', { roles: [] }, boss, store, { env })), 'invalid-argument');
  assert.equal(await code(runCallable('setRoles', { uid: 'fbBoss', roles: ['player'] }, boss, store, { env })), 'failed-precondition');   // not from yourself
  await runCallable('setRoles', { uid: 'uuid-9', roles: ['admin'] }, boss, store, { env });
  assert.equal(authAdmin.users[1].app_metadata.admin, true);
  assert.equal(await code(runCallable('setRoles', { uid: 'uuid-9', roles: [] }, { uid: 'uuid-9', admin: true }, store, { env })), 'failed-precondition');
  assert.equal(await code(runCallable('setRoles', { uid: 'uuid-9', roles: [] }, { uid: 'someone' }, store, { env })), 'permission-denied');
});

test('a ladder organiser may run the ladder but is not an administrator elsewhere', async () => {
  const { store } = await fresh(), env = { authAdmin: memoryAuth(), readPublic: async () => null };
  const organiser = { uid: 'org1', admin: false, roles: ['organiser:ladder'] }, triaceOrganiser = { uid: 'org2', admin: false, roles: ['organiser:triace'] };
  assert.equal(await code(runCallable('ladderAction', { action: 'enroll', playerId: 'p1' }, organiser, store, { env })), 'failed-precondition');   // allowed in; this player does not exist
  assert.equal(await code(runCallable('ladderAction', { action: 'enroll', playerId: 'p1' }, triaceOrganiser, store, { env })), 'permission-denied');
  assert.equal(await code(runCallable('listAdmins', {}, organiser, store, { env })), 'permission-denied');
});

test('the roles screen lists enabled accounts with roles and nothing secret', async () => {
  const { store } = await fresh(), authAdmin = memoryAuth(), env = { authAdmin };
  authAdmin.users.push({ id: 'u1', email: 'boss@traice.local', password: 'SECRET', app_metadata: { admin: true, legacy_uid: 'fbBoss' } }, { id: 'u2', email: 'maya@player.traice.local', app_metadata: {} },
    { id: 'u3', email: 'gone@captain.traice.local', app_metadata: {}, banned_until: '2999-01-01T00:00:00Z' });
  const { accounts } = await runCallable('listAccounts', {}, { uid: 'fbBoss', admin: true }, store, { env });
  assert.deepEqual(accounts.map(a => [a.username, a.roles, a.you]), [['boss', ['admin'], true], ['maya', ['player'], false]]);
  assert.ok(!JSON.stringify(accounts).includes('SECRET'));
  assert.equal(await code(runCallable('listAccounts', {}, { uid: 'x' }, store, { env })), 'permission-denied');
});

test('kocWrite: organisers write the season, captains only lineups, visitors nothing; the database applies paths together and removes on null', async () => {
  const { db, store } = await fresh();
  await db.query("insert into raw.firebase_nodes (source, path, value) values ('po-bid', '/koc_s3/teams', $1::jsonb), ('koc2-20fb8', '/koc_s3/schedule', $2::jsonb)", [JSON.stringify({ t1: { name: 'Aces', wins: 1 } }), JSON.stringify({ s1: { week: 1 } })]);
  const env = { writeKoc: async ops => (await db.query('select write_koc($1::jsonb) v', [JSON.stringify(ops)])).rows[0].v };
  const read = async path => (await db.query('select read_koc($1) v', [path])).rows[0].v;
  const organiser = { uid: 'o', roles: ['organiser:koc'] }, captain = { uid: 'c', roles: ['captain'], kocTeamId: 't1' }, triaceCaptain = { uid: 'tc', roles: ['captain'] }, visitor = { uid: 'v', anonymous: true, roles: [] };
  assert.deepEqual(await runCallable('kocWrite', { ops: [{ path: 'koc_s3/teams/t1/wins', value: 2 }, { path: '/koc_s3/teams/t2', value: { name: 'Bees' } }, { path: 'koc_s3/matches/m1/week', value: 3 }] }, organiser, store, { env }), { written: 3 });
  assert.deepEqual(await read('koc_s3/teams'), { t1: { name: 'Aces', wins: 2 }, t2: { name: 'Bees' } });
  assert.deepEqual(await read('koc_s3/matches'), { m1: { week: 3 } });
  await runCallable('kocWrite', { ops: [{ path: 'koc_s3/teams/t1/wins', value: null }, { path: 'koc_s3/teams/t2', value: null }] }, { uid: 'a', admin: true }, store, { env });
  assert.deepEqual(await read('koc_s3/teams'), { t1: { name: 'Aces' } });
  await runCallable('kocWrite', { ops: [{ path: 'koc_s3/schedule/s1/week', value: 2 }] }, organiser, store, { env });
  assert.deepEqual(await read('koc_s3/schedule'), { s1: { week: 2 } }, 'a node only the older copy had is copied up before it changes');
  assert.equal((await runCallable('kocWrite', { ops: [{ path: 'koc_s3/lineupSubmissions/s1/t1', value: { a: 1 } }] }, captain, store, { env })).written, 1);
  assert.equal(await code(runCallable('kocWrite', { ops: [{ path: 'koc_s3/lineupSubmissions/s1/t2', value: 1 }] }, captain, store, { env })), 'permission-denied', 'not their own team');
  assert.equal(await code(runCallable('kocWrite', { ops: [{ path: 'koc_s3/lineupSubmissions/s1/t1', value: 1 }] }, triaceCaptain, store, { env })), 'permission-denied', 'a captain with no KOC team');
  assert.equal(await code(runCallable('kocWrite', { ops: [{ path: 'koc_s3/teams/t1/name', value: 'X' }] }, captain, store, { env })), 'permission-denied');
  assert.equal(await code(runCallable('kocWrite', { ops: [{ path: 'koc_s3/lineupSubmissions/s1/t1', value: 1 }] }, visitor, store, { env })), 'permission-denied');
  for (const path of ['KOC2DB/teams/x', 'koc_s3', 'koc_s3/__proto__/x', 'accountIndex/email/x', 'koc_s3//a']) assert.equal(await code(runCallable('kocWrite', { ops: [{ path, value: 1 }] }, organiser, store, { env })), 'invalid-argument', path);
  assert.equal(await code(runCallable('kocWrite', { ops: [] }, organiser, store, { env })), 'invalid-argument');
  assert.deepEqual(await read('koc_s3/teams'), { t1: { name: 'Aces' } }, 'refused changes wrote nothing');
});

test('KOC accounts and players: people read and write only their own, never the server-owned fields; organisers anything', async () => {
  const { db, store } = await fresh();
  await db.query("insert into raw.firebase_nodes (source, path, value) values ('po-bid', '/masterPprcUsers/u1', $1::jsonb), ('po-bid', '/masterPprcUsers/u2', $2::jsonb), ('po-bid', '/players/p1', $3::jsonb)",
    [JSON.stringify({ uid: 'u1', email: 'a@x.com', role: 'user', coins: 50 }), JSON.stringify({ uid: 'u2', email: 'b@x.com', role: 'user', coins: 5 }), JSON.stringify({ name: 'Sam', ownerUid: 'u1', rating: 4 })]);
  const env = { readKocPrivate: async p => (await db.query('select read_koc_private($1) v', [p])).rows[0].v, readKoc: async p => (await db.query('select read_koc($1) v', [p])).rows[0].v,
    writeKoc: async ops => (await db.query('select write_koc($1::jsonb) v', [JSON.stringify(ops)])).rows[0].v };
  const u1 = { uid: 'u1', roles: ['player'] }, visitor = { uid: 'v', anonymous: true, roles: [] }, organiser = { uid: 'o', roles: ['organiser:koc'] };
  const read = (path, who) => runCallable('kocRead', { path }, who, store, { env }), write = (ops, who) => runCallable('kocWrite', { ops }, who, store, { env });
  assert.equal((await read('masterPprcUsers/u1/email', u1)).value, 'a@x.com');
  assert.equal(await code(read('masterPprcUsers/u2', u1)), 'permission-denied'); assert.equal(await code(read('masterPprcUsers/u1', visitor)), 'permission-denied');
  assert.equal((await read('masterPprcUsers/u2/email', organiser)).value, 'b@x.com');
  assert.equal((await read('players/p1/name', visitor)).value, 'Sam', 'player records are readable by any signed-in visitor');
  assert.equal(await code(read('accountIndex/email', organiser)), 'invalid-argument');
  assert.equal((await read('koc_s3/teams', u1)).value, null);
  assert.deepEqual(await write([{ path: 'masterPprcUsers/u1/phone', value: '555' }, { path: 'players/p1/city', value: 'Dallas' }], u1), { written: 2 });
  assert.equal((await read('masterPprcUsers/u1/phone', u1)).value, '555');
  for (const [path, value] of [['masterPprcUsers/u1/coins', 9999], ['masterPprcUsers/u1/role', 'admin'], ['players/p1/rating', 9], ['players/p1/ownerUid', 'u1'], ['masterPprcUsers/u1', { uid: 'u1', role: 'user', coins: 9999 }]])
    assert.equal(await code(write([{ path, value }], u1)), 'permission-denied', path);
  assert.equal(await code(write([{ path: 'masterPprcUsers/u2/phone', value: '1' }], u1)), 'permission-denied', 'someone else’s account');
  assert.equal(await code(write([{ path: 'players/p1/city', value: 'X' }], { uid: 'u2', roles: ['player'] })), 'permission-denied', 'someone else’s player');
  assert.equal(await code(write([{ path: 'players/p1/city', value: 'X' }], visitor)), 'permission-denied');
  assert.equal(await code(write([{ path: 'ratingsMaster/x', value: 1 }], u1)), 'permission-denied', 'organiser-only root');
  assert.equal((await write([{ path: 'players/p9', value: { name: 'New', ownerUid: 'u1' } }, { path: 'playerSearchIndex/sam', value: { playerId: 'p9' } }], u1)).written, 2);
  assert.equal(await code(write([{ path: 'players/p8', value: { name: 'Fake', ownerUid: 'u2' } }], u1)), 'permission-denied', 'a new player must be yours');
  assert.equal((await write([{ path: 'masterPprcUsers/u3', value: { uid: 'u3', role: 'user', email: 'c@x.com' } }], { uid: 'u3', roles: [] })).written, 1, 'creating your own account with role user');
  assert.equal((await write([{ path: 'masterPprcUsers/u2/coins', value: 6 }, { path: 'players/p1/rating', value: 5 }], organiser)).written, 2);
});

test('KOC admin actions: unclaim frees a player everywhere, contact update changes e-mail and phone; only KOC organisers', async () => {
  const { db, store } = await fresh(), authAdmin = memoryAuth();
  authAdmin.setEmail = async (id, email) => { if (authAdmin.users.some(u => u.email === email && u.id !== id)) throw new AccountError('email-exists', 'taken'); authAdmin.users.find(u => u.id === id).email = email; };
  authAdmin.users.push({ id: 'uuid-1', email: 'old@x.com', app_metadata: { legacy_uid: 'u1' } }, { id: 'uuid-2', email: 'taken@x.com', app_metadata: {} });
  const ins = (path, value) => db.query("insert into raw.firebase_nodes (source, path, value) values ('po-bid', $1, $2::jsonb)", [path, JSON.stringify(value)]);
  await ins('/players/p1', { fullName: 'Sam Lee', ownerUid: 'u1' }); await ins('/playerClaims/p1', { x: 1 }); await ins('/masterPprcUsers/u1', { uid: 'u1', playerId: 'p1', email: 'old@x.com' });
  await ins('/claimedRosters/sam_lee', { name: 'Sam  Lee', uid: 'u1' }); await ins('/claimedRosters/other', { name: 'Zed', uid: 'u9' }); await ins('/playerSearchIndex/sam', { p1: true, p2: true });
  const env = { authAdmin, readKocPrivate: async p => (await db.query('select read_koc_private($1) v', [p])).rows[0].v, writeKoc: async ops => (await db.query('select write_koc($1::jsonb) v', [JSON.stringify(ops)])).rows[0].v };
  const org = { uid: 'o', roles: ['organiser:koc'] }, person = { uid: 'u1', roles: ['player'] }, now = () => 5000, read = p => env.readKocPrivate(p);
  assert.equal(await code(runCallable('kocUnclaimPlayer', { playerId: 'p1' }, person, store, { env, now })), 'permission-denied');
  assert.equal(await code(runCallable('kocUnclaimPlayer', { playerId: 'nope' }, org, store, { env, now })), 'not-found');
  assert.deepEqual(await runCallable('kocUnclaimPlayer', { playerId: 'p1' }, org, store, { env, now }), { ok: true, playerId: 'p1', uid: 'u1', freedName: 'Sam Lee' });
  assert.equal(await read('players/p1'), null); assert.equal(await read('claimedRosters/sam_lee'), null); assert.equal((await read('claimedRosters/other')).uid, 'u9');
  assert.deepEqual(await read('playerSearchIndex/sam'), { p2: true }); const rec = await read('masterPprcUsers/u1'); assert.deepEqual([rec.playerId, rec.profileCompleted], [undefined, false]);
  assert.equal(await code(runCallable('kocUpdateContact', { uid: 'u1', email: 'new@x.com' }, person, store, { env, now })), 'permission-denied');
  assert.equal(await code(runCallable('kocUpdateContact', { uid: 'u1', email: 'bad' }, org, store, { env, now })), 'invalid-argument');
  assert.equal(await code(runCallable('kocUpdateContact', { uid: 'u1', email: 'taken@x.com' }, org, store, { env, now })), 'already-exists');
  assert.equal(await code(runCallable('kocUpdateContact', { uid: 'zz', email: 'a@b.co' }, org, store, { env, now })), 'not-found');
  assert.deepEqual(await runCallable('kocUpdateContact', { uid: 'u1', email: 'New@X.com', phone: '555' }, org, store, { env, now }), { ok: true, uid: 'u1', email: 'new@x.com', phone: '555' });
  assert.equal(authAdmin.users[0].email, 'new@x.com'); assert.deepEqual([(await read('masterPprcUsers/u1')).email, (await read('masterPprcUsers/u1')).phone], ['new@x.com', '555']);
});
