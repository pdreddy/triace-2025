import test from 'node:test';
import assert from 'node:assert/strict';
import { publicStateToApp } from '../../src/models/tournament.js';
import { playerProfile } from '../../src/models/player.js';
import { fromCourt, toCourt } from '../../src/features/scoring/model.js';
import { poll } from '../../src/services/poll.js';

test('public snapshots exclude private nodes and preserve unavailable fields independently', () => {
  const unavailable = new Set(['calendar']);
  const state = publicStateToApp(
    { settings: {}, registrations: { secret: true }, accounts: {}, season1: { teams: {} } },
    unavailable,
  );
  unavailable.clear();
  assert.deepEqual(state.unavailable, ['calendar']);
  assert.deepEqual(state.legacySeasons, { s1: { teams: {} } });
  assert.equal('accounts' in state || 'registrations' in state, false);
});

test('profile distinguishes unknown player from one with no matches', () => {
  assert.equal(playerProfile('a', { info: null }), null);
  const player = playerProfile('a', { info: { name: 'A' }, rating: null });
  assert.deepEqual(player.recent, []);
  assert.deepEqual(player.years, {});
});

test('score editor round trips numeric scores and tiebreaks, including zero', () => {
  for (const court of [
    { type: 'singles', set: { home: 7, away: 6, tiebreak: { home: 7, away: 0 } } },
    { type: 'super', home: 0, away: 10 },
  ])
    assert.deepEqual(toCourt(court.type, fromCourt(court.type, court)), court);
});

test('polling serializes requests and refreshes after an error even if data is identical', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const results = [];
  let calls = 0,
    release;
  const stop = poll(
    () => {
      calls++;
      if (calls === 1)
        return new Promise((resolve) => {
          release = resolve;
        });
      if (calls === 2) throw new Error('offline');
      return 1;
    },
    (value) => results.push(value),
    (e) => results.push(e.message),
    100,
  );
  t.mock.timers.tick(200);
  assert.equal(calls, 1);
  release(1);
  await Promise.resolve();
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(100);
    await Promise.resolve();
  }
  stop();
  assert.deepEqual(results, [1, 'offline', 1]);
});

import { standings, seasonsOf } from '../../src/features/koc/standings.js';
test('KOC separates archived seasons and computes wins and court difference', () => {
  const archive = [
    { id: 's2', match_id: 'm', home_name: 'A', away_name: 'B', home: 2, away: 3 },
    { id: 's1', match_id: 'n', home_name: 'C', away_name: 'D', home: 5, away: 0 },
  ];
  const seasons = seasonsOf({ seasons: [], archive });
  assert.equal(seasons.length, 2);
  assert.deepEqual(standings(seasons[0]), [
    { name: 'B', wins: 1, played: 1, difference: 1 },
    { name: 'A', wins: 0, played: 1, difference: -1 },
  ]);
});
