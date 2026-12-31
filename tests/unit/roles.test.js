import test from 'node:test';
import assert from 'node:assert/strict';
import { rolesOf, validRoles, canOrganise, isRole } from '@pprc/core/roles.js';
import { callerFromUser } from '../../supabase/functions/_shared/auth.js';

test('roles come from app_metadata.roles, the older admin flag and the sign-in address', () => {
  assert.deepEqual(rolesOf({ app_metadata: { roles: ['player', 'organiser:ladder', 'nonsense'] } }), ['organiser:ladder', 'player']);
  assert.deepEqual(rolesOf({ app_metadata: { admin: true } }), ['admin']);
  assert.deepEqual(rolesOf({ email: 'Arju@Captain.Traice.Local' }), ['captain']);
  assert.deepEqual(rolesOf({ email: 'maya@player.traice.local', app_metadata: { roles: ['captain'] } }), ['captain', 'player']);
  assert.deepEqual(rolesOf({ admin: true, captain: true, roles: ['organiser:koc'] }), ['admin', 'captain', 'organiser:koc']);   // the browser's user object
  assert.deepEqual(rolesOf({ user_metadata: { roles: ['admin'] }, email: 'x@gmail.com' }), [], 'a person can edit user_metadata, so it never grants anything');
  assert.deepEqual(rolesOf(null), []);
});

test('only known roles are accepted, and a list is sorted without repeats', () => {
  assert.deepEqual(validRoles(['player', 'admin', 'player']), ['admin', 'player']);
  assert.ok(isRole('organiser:triace') && !isRole('organiser:chess') && !isRole('Admin'));
  assert.throws(() => validRoles(['admin', 'root']), /not a role/);
  assert.throws(() => validRoles('admin'), /list/);
});

test('an administrator organises every module, an organiser only their own', () => {
  assert.ok(canOrganise(['admin'], 'koc') && canOrganise(['organiser:ladder'], 'ladder'));
  assert.ok(!canOrganise(['organiser:ladder'], 'triace') && !canOrganise(['captain', 'player'], 'ladder'));
});

test('the caller carries roles, and a banned or unknown account has none', () => {
  assert.deepEqual(callerFromUser({ id: 'u1', app_metadata: { roles: ['organiser:triace'] } }).roles, ['organiser:triace']);
  assert.equal(callerFromUser({ id: 'u1', app_metadata: { roles: ['admin'] } }).admin, true);
  assert.deepEqual(callerFromUser({ id: 'u1', banned_until: '2999-01-01T00:00:00Z', app_metadata: { admin: true } }), { uid: null, admin: false, roles: [] });
});

test('a captain account carries the KOC team it runs, only when it has one', () => {
  assert.equal(callerFromUser({ id: 'u', app_metadata: { roles: ['captain'], koc_team_id: 'team_9' } }).kocTeamId, 'team_9');
  assert.ok(!('kocTeamId' in callerFromUser({ id: 'u', app_metadata: { roles: ['captain'] } })));
});
