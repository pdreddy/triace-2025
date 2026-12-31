import express from 'express';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createApi } from '../../server/api.js';
import { localDatabase } from '../../server/development.js';
import { issueCode } from '../../server/triace.js';

test('season login, authorization, revocation and sign-out use database sessions', async t => {
  const db = await localDatabase({ TRAICE_ADMIN_USERNAME: 'organizer', TRAICE_ADMIN_PASSWORD: 'test-password-123' });
  const server = createServer(express().use(createApi(db, { demo: true })));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await db.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/triace`;
  let cookie = '';
  async function request(path, method = 'GET', body) {
    const response = await fetch(url + path, { method, headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    const text = await response.text();
    return { status: response.status, body: text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  assert.equal((await request('/session')).body.role, null);
  assert.equal((await request('/teams/A1', 'PATCH', { balls: 1 })).status, 401);
  assert.equal((await request('/session', 'POST', { code: 'wrong' })).status, 403);
  assert.equal((await request('/session', 'POST', { code: 'A1#' })).body.role, 'A1');
  assert.equal((await request('/session')).body.role, 'A1');
  assert.equal((await request('/teams/A2', 'PATCH', { balls: 1 })).status, 403);
  assert.equal((await request('/teams/A1', 'PATCH', { balls: 1 })).status, 200);
  await db.transaction(client => issueCode(client, 'A1', 'new-test-code'));
  assert.equal((await request('/session')).body.role, null);
  assert.equal((await request('/session', 'POST', { code: 'new-test-code' })).body.role, 'A1');
  assert.equal((await request('/session', 'DELETE', {})).body.role, null);
  assert.equal((await request('/session')).body.role, null);
});
