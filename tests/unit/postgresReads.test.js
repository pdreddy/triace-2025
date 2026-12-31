import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { publicStateToApp } from '../../src/models/tournament.js';
import { rulesOf, DEFAULT_SEASON_NAME } from '@traice/core/tournament.js';
import { mutateState, pgStore } from '@pprc/state/mutate.js';
import { loadAll } from '../../scripts/postgres/load.mjs';

const setup = async () => {
  const db = new PGlite();
  await loadAll(db, {
    rows: {},
    raw: [
      { source: 'multiclub-890ea', path: '/pprcMaster/playerList', value: { p_a: { name: 'A', overall: 4 } } },
    ],
  });
  await mutateState(pgStore(db), 'traice2_0', () => ({
    state: {
      settings: { registrationEnabled: true },
      tierConfig: { goat: {} },
      configRevision: 3,
      tiers: { goat: { name: 'GOAT' } },
      fixtures: { f1: { round: 1 } },
      season1: { teams: { t: 1 } },
      registrations: { t1: { phone: '555' } },
    },
  }));
  await mutateState(pgStore(db), 'traice2_0/ladder', () => ({
    state: {
      index: { cur: 'y2026' },
      public: { y2026: { players: { a: { name: 'A' } } } },
      accounts: { u: { email: 'x' } },
    },
  }));
  const rpc = async (name, params) => {
    const sql = {
      read_public: 'select read_public($1) as v',
      public_state: 'select public_state($1) as v',
      player_profile: 'select player_profile($1) as v',
    };
    return (await db.query(sql[name], Object.values(params))).rows[0].v;
  };
  return { db, rpc };
};

test('PPRC reads come back in the shape Firebase gives, and private paths are refused', async () => {
  const { rpc, db } = await setup();
  assert.deepEqual(await rpc('read_public', ['pprcMaster/playerList']), { p_a: { name: 'A', overall: 4 } });
  assert.equal(await rpc('read_public', ['pprcMaster/players/p_none']), null);
  await assert.rejects(rpc('read_public', ['traice2_0/registrations']), /not a public path/);
  await db.close();
});

test('the tournament state reaches the app in the same shape subscribePublic gives it from Firebase, with private data left out', async () => {
  const { rpc, db } = await setup();
  const app = publicStateToApp(await rpc('public_state', { p_key: 'traice2_0' }));
  assert.deepEqual(app.settings, { registrationEnabled: true });
  assert.equal(app.configRevision, 3);
  assert.deepEqual(app.legacySeasons, { s1: { teams: { t: 1 } } });
  assert.deepEqual(app.fixtures, { f1: { round: 1 } });
  assert.deepEqual(app.leagueRules, rulesOf({}));
  assert.deepEqual(app.season, { name: DEFAULT_SEASON_NAME });
  assert.deepEqual([app.seasons, app.schedules, app.unavailable], [{}, {}, []]);
  await db.close();
  assert.ok(!('registrations' in app) && app.earlyBird === undefined);
  const empty = publicStateToApp({}); // a database with nothing in it: the same defaults Firebase gives
  assert.deepEqual([empty.settings, empty.tierConfig, empty.configRevision, empty.tiers], [null, {}, 0, {}]);
});

test('a single public profile read combines the four nodes and treats ids literally', async () => {
  const { db, rpc } = await setup();
  try {
    const nodes = {
      players: { name: 'Ada' },
      ratings: { overall: 5 },
      recent: [{ won: true }],
      historyYears: { 2026: 1 },
    };
    for (const [path, value] of Object.entries(nodes)) {
      await db.query('insert into raw.source_nodes(source, path, value) values ($1, $2, $3)', [
        'multiclub-890ea',
        '/pprcMaster/' + path,
        JSON.stringify({ ada: value }),
      ]);
    }
    const profile = await rpc('player_profile', { p_id: 'ada' });
    assert.deepEqual(profile, {
      info: nodes.players,
      rating: nodes.ratings,
      recent: nodes.recent,
      years: nodes.historyYears,
    });
    for (const id of ['missing', 'ada/name', '../registrations', '']) {
      assert.deepEqual(await rpc('player_profile', { p_id: id }), {
        info: null,
        rating: null,
        recent: null,
        years: null,
      });
    }
  } finally {
    await db.close();
  }
});
