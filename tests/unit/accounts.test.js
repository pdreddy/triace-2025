import test from 'node:test';
import assert from 'node:assert/strict';
import { planAccounts, applyAccounts, loginsCsv, randomPassword } from '../../scripts/postgres/accounts.mjs';

const exported = { users: [
  { localId: 'cap_t1', email: 'arjuraj@captain.traice.local', displayName: 'arjuraj (captain)', passwordHash: 'HASH', salt: 'S' },
  { localId: 'A1', email: 'Reddi2026@Traice.Local', customAttributes: '{"admin":true}' },
  { localId: 'P1', email: 'maya@player.traice.local' },
  { localId: 'D1', email: 'old@captain.traice.local', disabled: true },
  { localId: 'X1', email: 'someone@gmail.com' },
  { localId: 'anon1', providerUserInfo: [] }, { localId: 'anon2' },
  { localId: 'G1', providerUserInfo: [{ providerId: 'google.com' }] },
  { localId: 'B1', email: 'bad@traice.local', customAttributes: '{not json' }
] };

test('the plan keeps usernames and old uids, marks administrators, bans disabled accounts, and skips anonymous visitors', () => {
  const plan = planAccounts(exported, () => 0), byEmail = Object.fromEntries(plan.create.map(i => [i.body.email, i]));
  assert.deepEqual(plan.counts, { admin: 1, captain: 2, player: 1, other: 2 });
  assert.deepEqual(plan.skipped, { anonymous: 2, noEmail: 1 });
  assert.deepEqual(byEmail['arjuraj@captain.traice.local'].body, { email: 'arjuraj@captain.traice.local', email_confirm: true, app_metadata: { legacy_uid: 'cap_t1' }, user_metadata: { displayName: 'arjuraj (captain)' } });
  assert.deepEqual(byEmail['reddi2026@traice.local'].body.app_metadata, { legacy_uid: 'A1', admin: true });   // email lower-cased: sign-in names are case-insensitive
  assert.equal(byEmail['old@captain.traice.local'].body.ban_duration, '876000h');
  assert.equal(byEmail['bad@traice.local'].body.app_metadata.admin, undefined);                               // unreadable claims never grant admin
  assert.ok(plan.create.every(i => !JSON.stringify(i.body).includes('HASH') && !('password' in i.body)), 'no Firebase hash is copied; the password is added only when sending');
});

test('passwords are long, random per account, and never from Math.random', () => {
  const plan = planAccounts(exported);
  assert.ok(plan.create.every(i => i.password.length === 20));
  assert.equal(new Set(plan.create.map(i => i.password)).size, plan.create.length);
  assert.equal(randomPassword(() => 0, 5), 'aaaaa');
});

test('applying sends each account once with the service key, leaves existing ones alone, and reports failures', async () => {
  const plan = planAccounts(exported, () => 1), sent = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body); sent.push({ url, auth: init.headers.Authorization, body });
    if (body.email.startsWith('maya')) return { ok: false, status: 422, text: async () => '{"msg":"A user with this email address has already been registered"}' };
    if (body.email.startsWith('old')) return { ok: false, status: 500, text: async () => '' };
    return { ok: true, status: 200, text: async () => '{}' };
  };
  const result = await applyAccounts(plan, { url: 'https://abc.supabase.co/', serviceKey: 'SERVICE', fetchImpl });
  assert.equal(sent.length, plan.create.length); assert.ok(sent.every(s => s.url === 'https://abc.supabase.co/auth/v1/admin/users' && s.auth === 'Bearer SERVICE' && s.body.password.length === 20));
  assert.deepEqual([result.created.length, result.existing, result.failed], [plan.create.length - 2, ['maya@player.traice.local'], [{ email: 'old@captain.traice.local', status: 500 }]]);
  const csv = loginsCsv(result.created); assert.match(csv, /^email,password,role\n/); assert.ok(!csv.includes('maya@') && !csv.includes('old@'));
});

test('KOC people keep their real e-mail, get roles from masterPprcUsers, and are never made club admins', () => {
  const exported = { users: [{ localId: 'k1', email: 'Sam@Example.com' }, { localId: 'k2', email: 'cap@example.com' }, { localId: 'k3', email: 'boss@example.com' }, { localId: 'k4', email: 'stranger@example.com' }] };
  const kocUsers = { k1: { role: 'user' }, k2: { role: 'user', captainTeamId: 'team_9' }, k3: { role: 'admin' } };
  const plan = planAccounts(exported, () => 0, { kocUsers }), by = Object.fromEntries(plan.create.map(i => [i.body.email, i.body.app_metadata]));
  assert.deepEqual(by['sam@example.com'], { legacy_uid: 'k1', roles: ['player'] });
  assert.deepEqual(by['cap@example.com'], { legacy_uid: 'k2', roles: ['captain', 'player'], koc_team_id: 'team_9' });
  assert.deepEqual(by['boss@example.com'], { legacy_uid: 'k3', roles: ['organiser:koc', 'player'] });
  assert.deepEqual(by['stranger@example.com'], { legacy_uid: 'k4' });
  assert.deepEqual(plan.counts, { admin: 0, captain: 0, player: 0, other: 1, koc: 3 });
  assert.ok(plan.create.every(i => i.body.app_metadata.admin === undefined));
});
