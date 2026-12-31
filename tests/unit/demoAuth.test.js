import test from 'node:test';
import assert from 'node:assert/strict';
import { createClubService } from '../../src/services/club.js';

test('concurrent auth subscriptions share the initial session request', async (t) => {
  let finish;
  const reply = new Promise((resolve) => {
    finish = resolve;
  });
  const fetch = t.mock.method(globalThis, 'fetch', () => reply);
  const service = createClubService(),
    users = [],
    errors = [];
  const offA = service.subscribeAuth(
    (user) => users.push(user),
    (error) => errors.push(error),
  );
  const offB = service.subscribeAuth(
    (user) => users.push(user),
    (error) => errors.push(error),
  );
  assert.equal(
    fetch.mock.callCount(),
    1,
    'two anonymous sessions could leave the cookie and UI with different owners',
  );
  finish({ ok: true, json: async () => ({ uid: 'same-session', anonymous: true }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(users.length >= 2);
  assert.ok(users.every((user) => user.uid === 'same-session'));
  assert.deepEqual(errors, []);
  offA();
  offB();
});

test('sign-in waits for an in-flight session read before changing the cookie', async (t) => {
  let release;
  const initial = new Promise((resolve) => {
    release = resolve;
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    if (calls.length === 1) return initial;
    if (url.endsWith('/login')) return { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({ uid: 'admin', admin: true }) };
  });
  const users = [];
  const service = createClubService();
  const stop = service.subscribeAuth(
    (user) => users.push(user),
    () => {},
  );
  const signingIn = service.login('organizer', 'password');
  await Promise.resolve();
  assert.equal(calls.length, 1);
  release({ ok: true, json: async () => ({ uid: 'guest', anonymous: true }) });
  await signingIn;
  assert.deepEqual(calls, ['/api/session', '/api/login', '/api/session']);
  assert.equal(users.at(-1).uid, 'admin');
  stop();
});

test('a subscription started during sign-in waits for the new session', async (t) => {
  let complete;
  const login = new Promise((resolve) => {
    complete = resolve;
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    if (url.endsWith('/login')) return login;
    return { ok: true, json: async () => ({ uid: 'signed-in', admin: true }) };
  });
  const service = createClubService();
  const signingIn = service.login('admin', 'password');
  await new Promise((resolve) => setImmediate(resolve));
  const seen = [];
  const stop = service.subscribeAuth(
    (user) => seen.push(user),
    () => {},
  );
  assert.deepEqual(calls, ['/api/login']);
  complete({ ok: true, json: async () => ({}) });
  await signingIn;
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(seen.every((user) => user.uid === 'signed-in'));
  stop();
});
