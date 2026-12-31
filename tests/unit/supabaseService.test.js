import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSupabaseService, uidOf } from '../../src/services/supabase.js';
import { createClubService } from '../../src/services/club.js';

// A fake of the parts of the Supabase client the service uses.
function fakeClient({ session = null, fresh } = {}) {
  const state = { session, listeners: new Set(), signIns: [], anonymous: 0, signedOut: 0, error: null };
  const emit = () => state.listeners.forEach(fn => fn('SIGNED_IN', state.session));
  state.auth = {
    getSession: async () => ({ data: { session: state.session } }),
    getUser: async () => ({ data: { user: fresh ?? state.session?.user ?? null } }),
    signInWithPassword: async credentials => { state.signIns.push(credentials); return state.error ? { error: state.error } : { error: null }; },
    signInAnonymously: async () => { state.anonymous++; return { error: null }; },
    signOut: async () => { state.signedOut++; return { error: null }; },
    onAuthStateChange: fn => { state.listeners.add(fn); return { data: { subscription: { unsubscribe: () => state.listeners.delete(fn) } } }; }
  };
  state.emit = session => { state.session = session; state.listeners.forEach(fn => fn('X', session)); };
  return state;
}
const user = (extra = {}) => ({ id: 'uuid-1', email: 'a@captain.traice.local', is_anonymous: false, app_metadata: { legacy_uid: 'cap_t1' }, ...extra });
const later = (ms = 30) => new Promise(r => setTimeout(r, ms));
const setup = ({ fresh, session, respond } = {}) => {
  const client = fakeClient({ session, fresh }), calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null }); return (respond ?? (() => ({ ok: true, status: 200, json: async () => ({ result: { ok: true } }) })))(url, init, calls); };
  return { client, calls, service: createSupabaseService({ url: 'https://abc.supabase.co/', anonKey: 'anon-key', client, fetchImpl, intervalMs: 20 }) };
};

test('the active club service offers every method the screens call', () => {
  const root = new URL('../../', import.meta.url).pathname, used = new Set();
  const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!['node_modules', 'dist'].includes(entry.name)) walk(file); } else if (/\.jsx?$/.test(entry.name) && !/src\/services\//.test(file)) for (const m of fs.readFileSync(file, 'utf8').matchAll(/\bservice\??\.(\w+)/g)) used.add(m[1]); } };
  walk(path.join(root, 'src')); walk(path.join(root, 'packages'));
  const offered = new Set(Object.keys(createClubService())), missing = [...used].filter(name => !offered.has(name) && !['loading', 'setupError', 'ladderDemo'].includes(name));
  assert.ok(used.size > 25, `found only ${used.size} service methods used`);
  assert.deepEqual(missing, [], `the screens call these, the club service does not offer them: ${missing}`);
});

test('a save posts {data} to the Edge Function with the person’s token and returns the result; failures carry the server’s message', async () => {
  const session = { access_token: 'user-token', user: user() };
  const { service, calls } = setup({ session, respond: (_url, _init, all) => (all.length === 1 ? { ok: true, status: 200, json: async () => ({ result: { teamId: 't1' } }) } : { ok: false, status: 400, json: async () => ({ error: { status: 'failed-precondition', message: 'Registration is closed.' } }) }) });
  assert.deepEqual(await service.register({ teamId: 't1' }), { teamId: 't1' });
  assert.equal(calls[0].url, 'https://abc.supabase.co/functions/v1/api/registerTeam'); assert.deepEqual(calls[0].body, { data: { teamId: 't1' } });
  assert.equal(calls[0].init.headers.Authorization, 'Bearer user-token'); assert.equal(calls[0].init.headers.apikey, 'anon-key');
  await assert.rejects(service.saveConfiguration({}), /Registration is closed\./);
  assert.equal((await setup({ respond: () => { throw new Error('offline'); } }).service.recalculate().catch(e => e.message)), 'Could not reach the server. Check your connection and retry.');
  assert.match(await setup({ respond: () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }) }).service.recalculate().catch(e => e.message), /request failed \(502\)/);
});

test('the right Edge Function is called for each method, including the ones whose names differ', async () => {
  const { service, calls } = setup({ session: { access_token: 't', user: user() } });
  const map = { register: 'registerTeam', recalculate: 'recalculateTiers', getGroupRosterDrafts: 'groupRosterDrafts', importSeason1: 'importSeason1', ladderAction: 'ladderAction', syncPprcUtr: 'syncPprcUtr', createAdmin: 'createAdmin', backupNow: 'backupNow' };
  for (const [method, name] of Object.entries(map)) { await service[method]({ x: 1 }); assert.ok(calls.at(-1).url.endsWith(`/api/${name}`), `${method} -> ${name}`); }
  await service.importSeason1({ id: 's1' }); assert.deepEqual(calls.at(-1).body, { data: { season: { id: 's1' } } });
  await service.recalculate(); assert.deepEqual(calls.at(-1).body, { data: {} });
});

test('private data goes through readPrivate and comes back as the value; a poster’s own posts are fetched by id', async () => {
  const answers = { 'registrations/t1': { phone: '1' }, 'teamsByOwner/cap_t1': { t1: true }, 'partnerByOwner/u1': { p1: true, p2: true }, 'partnerPrivate/p1': { whatsapp: 'a' }, 'partnerPrivate/p2': null };
  const { service, calls } = setup({ session: { access_token: 't', user: user() }, respond: (url, init) => ({ ok: true, status: 200, json: async () => ({ result: { value: answers[JSON.parse(init.body).data.path] ?? null } }) }) });
  assert.deepEqual(await service.getMyRegistration('t1'), { phone: '1' });
  const seen = []; const stopTeams = service.subscribeMyTeams('cap_t1', v => seen.push(v)), mine = []; const stopPosts = service.subscribeMyPartnerPosts('u1', v => mine.push(v));
  await later(60); stopTeams(); stopPosts();
  assert.deepEqual(seen, [{ t1: true }]); assert.deepEqual(mine, [{ p1: { whatsapp: 'a' } }]);   // unchanged data is delivered once; a missing post is left out
  assert.ok(calls.every(c => c.url.endsWith('/api/readPrivate')));
});

test('a visitor is signed in anonymously; a person keeps their old uid and the admin right as Supabase says it is now', async () => {
  const { client, service } = setup(), seen = [], errors = [];
  const stop = service.subscribeAuth(v => seen.push(v), e => errors.push(e));
  client.emit(null); await later();
  assert.deepEqual(seen.at(-1), { uid: null, admin: false, anonymous: true }); assert.equal(client.anonymous, 1);
  client.emit(null); await later(); assert.equal(client.anonymous, 2, 'tried again after a later sign-out');
  const staleToken = user({ app_metadata: { legacy_uid: 'cap_t1', admin: true } }), nowRemoved = user({ app_metadata: { legacy_uid: 'cap_t1' } });
  const second = setup({ fresh: nowRemoved }); const out = []; second.service.subscribeAuth(v => out.push(v), () => {});
  second.client.emit({ access_token: 't', user: staleToken }); await later();
  assert.deepEqual(out.at(-1), { uid: 'cap_t1', email: 'a@captain.traice.local', admin: false, anonymous: false, captain: true, player: false });   // the token said admin; Supabase says no
  const third = setup({ fresh: user({ id: 'uuid-9', email: 'maya@player.traice.local', app_metadata: { admin: true } }) }); const p = []; third.service.subscribeAuth(v => p.push(v), () => {});
  third.client.emit({ access_token: 't', user: user({ is_anonymous: false }) }); await later();
  assert.deepEqual([p.at(-1).uid, p.at(-1).admin, p.at(-1).player], ['uuid-9', true, true]);
  stop(); client.emit(null); await later(); assert.equal(client.anonymous, 2, 'nothing after unsubscribing');
  assert.equal(uidOf({ id: 'x', app_metadata: {} }), 'x');
});

test('sign-in uses the same usernames: captain, player and organizer emails, forgiving captain passwords, and plain error messages', async () => {
  const { client, service } = setup();
  await service.captainLogin('ArjuRaj', 'Ranarj 4172'); assert.deepEqual(client.signIns.at(-1), { email: 'arjuraj@captain.traice.local', password: 'ranarj4172' });
  await service.playerLogin('Maya', 'Secret1'); assert.deepEqual(client.signIns.at(-1), { email: 'maya@player.traice.local', password: 'Secret1' });
  await service.login('Sam_Lee', 'pw'); assert.equal(client.signIns.at(-1).email, 'sam_lee@traice.local');
  await service.login('reddi2026', 'pw'); assert.equal(client.signIns.at(-1).email, 'reddi2026@traice.local');
  await service.login('boss@example.com', 'pw'); assert.equal(client.signIns.at(-1).email, 'boss@example.com');
  client.error = { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' };
  await assert.rejects(service.captainLogin('x', 'y'), /^Error: Wrong username or password\.$/);
  await assert.rejects(service.login('x', 'y'), /Wrong password, or no account/);
  client.error = { code: 'over_request_rate_limit', status: 429, message: 'x' }; await assert.rejects(service.playerLogin('x', 'y'), /Too many attempts/);
  client.error = { code: 'user_banned', status: 400, message: 'x' }; await assert.rejects(service.playerLogin('x', 'y'), /disabled/);
  await service.logout(); assert.equal(client.signedOut, 1);
});

test('a save refreshes the reads straight away, and a brand-new project is set up once', async () => {
  let revision = 1, setupCalls = 0;
  const respond = (url, init) => {
    if (url.includes('/rpc/public_state')) return { ok: true, status: 200, json: async () => (JSON.parse(init.body).p_key === 'traice2_0' ? { settings: setupCalls ? { x: 1 } : null, configRevision: revision } : {}) };
    if (url.endsWith('/api/bootstrapTournament')) { setupCalls++; return { ok: true, status: 200, json: async () => ({ result: { created: true } }) }; }
    revision++; return { ok: true, status: 200, json: async () => ({ result: {} }) };
  };
  const { service } = setup({ respond, session: { access_token: 't', user: user() } }); service.subscribePublic.length; const seen = [];
  const slow = createSupabaseService({ url: 'https://abc.supabase.co', anonKey: 'k', client: fakeClient({ session: { access_token: 't', user: user() } }), fetchImpl: async (url, init) => respond(url, init), intervalMs: 60000 });
  const stop = slow.subscribePublic(app => seen.push(app.configRevision));
  await later(60); assert.equal(setupCalls, 1, 'bootstrap called once'); assert.ok(seen.length >= 1);
  const before = seen.length; await slow.saveEarlyBird({}); await later(60);
  assert.ok(seen.length > before, 'the new value showed up without waiting for the next poll'); assert.equal(seen.at(-1), revision);
  assert.equal(setupCalls, 1); stop();
});

test('without a Supabase setup the error says exactly what to add', () => {
  assert.throws(() => createSupabaseService({ url: '', anonKey: '' }), /VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/);
});
