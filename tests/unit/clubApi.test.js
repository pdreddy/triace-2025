import express from 'express';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createApi } from '../../server/api.js';
import { localDatabase } from '../../server/development.js';

const team = (id, captain, utr) => ({
  teamId: id,
  whatsappPhone: '+15550009101',
  ace1Phone: '+15550009102',
  ace2Phone: '+15550009103',
  captain: { firstName: captain, singlesUtr: utr, doublesUtr: null },
  ace1: { fullName: `Ace One ${captain}`, singlesUtr: utr, doublesUtr: null },
  ace2: { fullName: `Ace Two ${captain}`, singlesUtr: utr, doublesUtr: null },
  selectedTier: 'higher',
  consent: true,
  rulesAccepted: true,
});

test('PostgreSQL API enforces roles, commits accounts with teams and revokes old sessions', async (t) => {
  const credentials = { username: 'organizer', password: 'local-test-only-4321' };
  const db = await localDatabase({
    TRAICE_ADMIN_USERNAME: credentials.username,
    TRAICE_ADMIN_PASSWORD: credentials.password,
  });
  const server = createServer(express().use(createApi(db)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await db.close();
  });
  const url = 'http://127.0.0.1:' + server.address().port;
  function client() {
    let cookie = '';
    return async (path, body, status = 200, origin = url) => {
      const res = await fetch(url + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const data = await res.json();
      assert.equal(res.status, status, path + ' ' + JSON.stringify(data).slice(0, 150));
      assert.match(res.headers.get('cache-control'), /no-store/);
      return data;
    };
  }
  const guest = client(),
    other = client(),
    admin = client(),
    captain = client();
  await guest('session');
  await other('session');
  await guest('registrations', undefined, 403);
  await guest('configuration', { admin: true }, 403);
  await guest('ladder-demo-seed', {}, 403);
  await guest('login', credentials, 403, 'https://wrong.invalid');
  await admin('login', credentials);
  await admin('calendar', {
    registrationOpens: '',
    registrationCloses: '',
    seasonStart: '2027-01-04',
    roundDays: 7,
    buffers: [],
    playoffGapWeeks: 1,
  });
  const payload = team('database-test-team-0001', 'Ada', 600);
  const registered = await guest('register', payload);
  assert.ok(registered.login);
  assert.equal((await guest('register', payload)).login, undefined);
  const mine = 'my-registration?teamId=' + payload.teamId;
  await other(mine, undefined, 403);
  await captain('captain-login', registered.login);
  assert.equal((await captain(mine)).whatsappPhone, payload.whatsappPhone);
  assert.doesNotMatch(JSON.stringify(await other('public')), /5550009101|Ace One Ada|password_hash/);
  const reset = await admin('reset-captain-login', { teamId: payload.teamId });
  await captain(mine, undefined, 403);
  await captain('captain-login', reset);
  await captain(mine);
  const secondAdmin = await admin('admin-create', { username: 'alex' });
  await other('login', secondAdmin);
  await other('registrations');
  await admin('admin-remove', { uid: secondAdmin.uid });
  await other('registrations', undefined, 403);
  await guest('koc', { action: 'season', name: 'Winter', version: 0 }, 403);
  const create = { action: 'season', name: 'Winter', version: 0 };
  const competition = await admin('koc', create);
  await admin('koc', create, 409);
  const season = competition.seasons[0].id;
  const teams = await admin('koc', { season, version: 1, action: 'team', name: 'West', budget: 100 });
  const sale = { season, version: 2, action: 'sale', name: 'Chris', team: teams.seasons[0].teams[0].id };
  await admin('koc', { ...sale, price: 150 }, 400);
  await admin('koc', { ...sale, price: 80 });
  assert.equal((await other('koc')).seasons[0].teams[0].budget, 20);
  await admin('backup-now', {});
  assert.equal((await db.query('select count(*)::int as n from club_private.backups')).rows[0].n, 1);
  assert.equal(
    (await db.query("select count(*)::int as n from club_private.accounts where role='captain'")).rows[0].n,
    1,
  );
});

test('organizer links one player account to the shared profile and TRIACE team', async (t) => {
  const db = await localDatabase({
    TRAICE_ADMIN_USERNAME: 'organizer',
    TRAICE_ADMIN_PASSWORD: 'local-test-only-4321',
  });
  const server = createServer(express().use(createApi(db)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });
  await db.query(
    `insert into raw.source_nodes(source,path,value) values ('multiclub-890ea','/pprcMaster/players',$1)`,
    [JSON.stringify({ p_example: { name: 'Example Player' }, p_captain: { name: 'Captain Player' } })],
  );
  const base = 'http://127.0.0.1:' + server.address().port;
  function client() {
    let cookie = '';
    return async (path, body, expected = 200, method = body ? 'POST' : 'GET') => {
      const res = await fetch(base + path, {
        method,
        headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const text = await res.text();
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        value = text;
      }
      assert.equal(res.status, expected, JSON.stringify(value));
      return value;
    };
  }
  const guest = client(),
    admin = client(),
    player = client();
  await guest('/api/player-accounts', { action: 'list' }, 403);
  await admin('/api/login', { username: 'organizer', password: 'local-test-only-4321' });
  const made = await admin('/api/player-accounts', {
    action: 'create',
    username: 'example',
    playerId: 'p_example',
    triaceTeam: 'A1',
  });
  assert.equal(typeof made.password, 'string');
  await admin('/api/player-accounts', { action: 'create', username: 'duplicate', playerId: 'p_example' }, 409);
  await player('/api/player-login', { username: made.username, password: made.password });
  const second = client();
  await second('/api/player-login', { username: made.username, password: made.password });
  await player('/api/change-password', { currentPassword: 'wrong', newPassword: 'new-password-123' }, 401);
  await player('/api/change-password', { currentPassword: made.password, newPassword: 'new-password-123' });
  assert.equal((await second('/api/session')).anonymous, true);
  await second('/api/player-login', { username: made.username, password: made.password }, 401);
  await second('/api/player-login', { username: made.username, password: 'new-password-123' });
  assert.equal((await player('/api/session')).playerId, 'p_example');
  assert.equal((await player('/api/triace/session')).role, 'A1');
  await player('/api/triace/teams/A1', { balls: 3 }, 200, 'PATCH');
  await player('/api/triace/teams/A2', { balls: 3 }, 403, 'PATCH');
  await player('/api/player-accounts', { action: 'list' }, 403);
  const reset = await admin('/api/player-accounts', { action: 'reset', uid: made.uid });
  assert.equal((await player('/api/session')).anonymous, true);
  await player('/api/player-login', { username: made.username, password: reset.password });
  await admin('/api/player-accounts', { action: 'remove', uid: made.uid });
  assert.equal((await player('/api/session')).anonymous, true);
  await player('/api/player-login', { username: made.username, password: reset.password }, 401);
  const registered = await admin('/api/register', team('captain-link-team-0001','Captain',600));
  const captain = client();
  await captain('/api/captain-login', registered.login);
  const captainUid = (await captain('/api/session')).uid;
  await admin('/api/player-accounts', {action:'link',uid:captainUid,playerId:'p_captain',triaceTeam:'B1'});
  assert.equal((await captain('/api/session')).playerId,'p_captain');
  assert.equal((await captain('/api/triace/session')).role,'B1');
  await admin('/api/player-accounts', {action:'remove',uid:captainUid},404);
});
