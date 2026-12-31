import test from 'node:test';
import assert from 'node:assert/strict';
import { signInAny } from '../../src/services/signIn.js';

const service = (accepts, calls = []) => Object.fromEntries(['login', 'captainLogin', 'playerLogin'].map(method => [method, async (name, password) => {
  calls.push(method); if (accepts !== method) throw new Error('Wrong username or password.');
}]));

test('a name is tried as admin, then captain, then player, and stops at the first that works', async () => {
  const calls = [];
  assert.equal(await signInAny(service('captainLogin', calls), ' arjuraj ', 'x'), 'captainLogin');
  assert.deepEqual(calls, ['login', 'captainLogin']);
  assert.equal(await signInAny(service('playerLogin'), 'maya', 'x'), 'playerLogin');
});

test('an e-mail address is only a plain account', async () => {
  const calls = [];
  await assert.rejects(signInAny(service('none', calls), 'a@b.com', 'x'), /Wrong username or password/);
  assert.deepEqual(calls, ['login']);
});

test('a wrong password is always the same sentence, but a network problem is shown as it is', async () => {
  await assert.rejects(signInAny(service('none'), 'nobody', 'x'), /^Error: Wrong username or password\.$/);
  const down = { login: async () => { throw new Error('Failed to fetch'); }, captainLogin: async () => { throw new Error('Wrong username or password.'); }, playerLogin: async () => { throw new Error('Wrong username or password.'); } };
  await assert.rejects(signInAny(down, 'nobody', 'x'), /Failed to fetch/);
});
