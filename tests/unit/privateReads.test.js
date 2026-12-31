import test from 'node:test';
import assert from 'node:assert/strict';
import { readPrivate } from '../../supabase/functions/_shared/privateReads.js';
import { callerFromUser, supabaseAuthenticator } from '../../supabase/functions/_shared/auth.js';

const state = {
  registrations: { t1: { ownerUid: 'cap_t1', phone: '111' }, t2: { ownerUid: 'cap_t2', owners: { co2: true }, phone: '222' } },
  teamsByOwner: { cap_t1: { t1: true }, cap_t2: { t2: true } },
  partnerPrivate: { p1: { ownerUid: 'u1', whatsapp: '+1' }, p2: { ownerUid: 'u2', whatsapp: '+2' } },
  partnerByOwner: { u1: { p1: true }, u2: { p2: true } },
  settings: { x: 1 }
};
const ladder = { accounts: { lu1: 'pl_a', lu2: 'pl_b' }, private: { y26: { requests: { pl_a: { r: 1 }, pl_b: { r: 2 } }, notifications: { pl_a: { n: 1 }, pl_b: { n: 2 } } } } };
const as = (uid, admin = false) => ({ uid, admin });
const code = (...args) => { try { readPrivate(...args); return 'allowed'; } catch (e) { return e.code; } };
const env = { state, ladder };

test('every private path follows database.rules.json: owner yes, someone else no, administrator yes, signed out no', () => {
  const cases = [
    ['registrations/t1', 'cap_t1', 'cap_t2'], ['registrations/t2', 'co2', 'cap_t1'],      // an owner, or a co-owner listed in owners
    ['teamsByOwner/cap_t1', 'cap_t1', 'cap_t2'], ['teamsByOwner/cap_t1/t1', 'cap_t1', 'cap_t2'],
    ['partnerPrivate/p1', 'u1', 'u2'], ['partnerPrivate/p1/whatsapp', 'u1', 'u2'],
    ['partnerByOwner/u1', 'u1', 'u2'],
    ['ladder/accounts/lu1', 'lu1', 'lu2'], ['ladder/private/y26/requests/pl_a', 'lu1', 'lu2'], ['ladder/private/y26/notifications/pl_a', 'lu1', 'lu2']
  ];
  for (const [path, owner, other] of cases) {
    assert.equal(code(path, as(owner), env), 'allowed', `${owner} reads ${path}`);
    assert.equal(code(path, as(other), env), 'permission-denied', `${other} must not read ${path}`);
    assert.equal(code(path, as('admin1', true), env), 'allowed', `admin reads ${path}`);
    assert.equal(code(path, { uid: null }, env), 'unauthenticated', `signed out reads ${path}`);
  }
});

test('the whole registration list, other nodes and the ladder bookkeeping are administrator-only, and a missing node is null for an administrator', () => {
  for (const path of ['registrations', 'teamsByOwner', 'partnerPrivate', 'partnerByOwner', 'ladder/accounts', 'ladder/private', 'ladder/private/y26/requests', 'settings', 'nothing/here', '', '/'])
    assert.equal(code(path, as('cap_t1'), env), 'permission-denied', path || '(empty)');
  assert.deepEqual(readPrivate('registrations', as('a', true), env), state.registrations);
  assert.equal(readPrivate('registrations/nope', as('a', true), env), null);
  assert.deepEqual(readPrivate('ladder/accounts/lu1', as('lu1'), env), 'pl_a');
});

test('values returned are the owner’s own record, and inherited or hostile keys never match', () => {
  assert.deepEqual(readPrivate('registrations/t1', as('cap_t1'), env), state.registrations.t1);
  for (const path of ['registrations/__proto__', 'registrations/constructor', 'teamsByOwner/__proto__', 'partnerPrivate/constructor/ownerUid'])
    assert.equal(code(path, as('cap_t1'), env), 'permission-denied', path);
  assert.equal(code('registrations/t3', as('cap_t3'), { state: { registrations: { t3: { ownerUid: undefined } } } }), 'permission-denied');   // no owner recorded: nobody but an administrator
  assert.equal(code('ladder/private/y26/requests/pl_a', as('x'), { ladder: { accounts: {}, private: ladder.private } }), 'permission-denied');   // an account linked to nobody
});

test('the caller comes from app_metadata only; user_metadata, which people can edit, is ignored', () => {
  const user = { id: 'uuid-1', email: 'a@captain.traice.local', is_anonymous: false, app_metadata: { legacy_uid: 'cap_t1' }, user_metadata: { admin: true, legacy_uid: 'cap_victim' } };
  assert.deepEqual(callerFromUser(user), { uid: 'cap_t1', admin: false, roles: ['captain'], anonymous: false, email: 'a@captain.traice.local' });
  assert.equal(callerFromUser({ id: 'uuid-2', app_metadata: { admin: true } }).admin, true);
  assert.equal(callerFromUser({ id: 'uuid-2', app_metadata: { admin: 'true' } }).admin, false);       // only the real boolean
  assert.equal(callerFromUser({ id: 'uuid-3', app_metadata: {} }).uid, 'uuid-3');                      // a new account with no old identity
  assert.equal(callerFromUser({ id: 'uuid-4', is_anonymous: true }).anonymous, true);
  const now = Date.parse('2026-06-01');
  assert.equal(callerFromUser({ id: 'x', app_metadata: { admin: true }, banned_until: '2026-07-01T00:00:00Z' }, now).uid, null);   // banned: nobody
  assert.equal(callerFromUser({ id: 'x', banned_until: '2026-01-01T00:00:00Z' }, now).uid, 'x');                                      // ban over
  assert.deepEqual(callerFromUser(null), { uid: null, admin: false, roles: [] });
});

test('the authenticator asks Supabase Auth on every request, treats a bad token as signed out, and fails loudly when Supabase is down', async () => {
  const calls = [], reply = (status, body) => async (url, init) => { calls.push({ url, init }); return { status, ok: status < 300, json: async () => body }; };
  const request = authorization => new Request('https://x/fn', { headers: authorization ? { authorization } : {} });
  const make = fetchImpl => supabaseAuthenticator({ url: 'https://abc.supabase.co/', anonKey: 'anon', fetchImpl });
  assert.deepEqual(await make(reply(200, { id: 'u', app_metadata: { admin: true } }))(request('Bearer tok')), { uid: 'u', admin: true, roles: ['admin'], anonymous: false, email: null });
  assert.equal(calls[0].url, 'https://abc.supabase.co/auth/v1/user'); assert.equal(calls[0].init.headers.Authorization, 'Bearer tok'); assert.equal(calls[0].init.headers.apikey, 'anon');
  assert.equal((await make(reply(401, {}))(request('Bearer expired'))).uid, null);
  assert.equal((await make(reply(403, {}))(request('Bearer anon-key'))).uid, null);
  const before = calls.length; assert.equal((await make(reply(200, {}))(request())).uid, null); assert.equal((await make(reply(200, {}))(request('Basic abc'))).uid, null); assert.equal(calls.length, before, 'no token, no call');
  await assert.rejects(make(reply(500, {}))(request('Bearer tok')), /answered 500/);
});
