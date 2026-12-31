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
