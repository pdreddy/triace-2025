import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import { pgStore } from '@pprc/state/mutate.js';
import { applyPlaceBet, applySettle, parseFixtureStart, levelForXp, matchWinnerTeamId, lineupPlan, validateLockedSubmission } from '@pprc/core/kocEconomy.js';
import { runCallable } from '../../supabase/functions/_shared/dispatch.js';

const fixture = { team1Id: 'a', team2Id: 'b', date: '2030-01-10', time: '6:00 pm', round: 'R1' }, teams = { a: { name: 'Aces' }, b: { name: 'Bees' } };
const fund = (coins, uid = 'u1') => ({ users: { [uid]: { coins, xp: 0, level: 1 } }, transactions: {}, predictions: {} });
const code = async p => { try { await p; return 'ok'; } catch (e) { return e.code; } };
const bet = (state, data, now = Date.UTC(2029, 0, 1)) => applyPlaceBet(state, { uid: 'u1', scheduleId: 's1', pickTeamId: 'a', stake: 50, ...data }, { fixture, teams }, now, () => 'XYZ');

test('a bet spends the stake, records a 2x open prediction, and refuses bad bets', () => {
  const { state, result } = bet(fund(100));
  assert.equal(state.users.u1.coins, 50); assert.equal(result.payout, 100);
  const pred = Object.values(state.predictions.u1)[0]; assert.deepEqual([pred.status, pred.pickName, pred.t2Name], ['open', 'Aces', 'Bees']);
  assert.deepEqual(state.transactions.u1.map(t => [t.type, t.amount]), [['debit', 50]]);
  const fails = (s, data, now) => { try { bet(s, data, now); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(fails(fund(100), { stake: 9 }), 'invalid-argument'); assert.equal(fails(fund(100), { pickTeamId: 'z' }), 'invalid-argument');
  assert.equal(fails(fund(10), {}), 'failed-precondition'); assert.equal(fails(state, {}), 'already-exists');
  assert.equal(fails(fund(100), {}, Date.UTC(2031, 0, 1)), 'failed-precondition', 'started');
  assert.throws(() => applyPlaceBet(fund(100), { uid: 'u1', scheduleId: 's1', pickTeamId: 'a', stake: 50 }, { fixture: null, teams }, 0), /Fixture not found/);
});

test('a decided approved result pays winners once, with XP and a level-up bonus, and loses the others', () => {
  let { state } = bet(fund(100)); state.users.u2 = { coins: 100, xp: 80, level: 1 };
  state = applyPlaceBet(state, { uid: 'u2', scheduleId: 's1', pickTeamId: 'b', stake: 20 }, { fixture, teams }, Date.UTC(2029, 0, 1), () => 'QQQ').state;
  const match = { t1Id: 'a', t2Id: 'b', scheduleId: 's1', status: 'APPROVED', lines: [{ setWins: { team1: 2, team2: 0 } }, { setWins: { team1: 2, team2: 1 } }, { setWins: { team1: 0, team2: 2 } }] };
  assert.equal(matchWinnerTeamId(match), 'a');
  const settled = applySettle(state, 'm1', match, 5000); assert.equal(settled.settled, 2);
  assert.equal(settled.state.users.u1.coins, 50 + 100); assert.equal(settled.state.users.u1.xp, 25);
  assert.equal(settled.state.users.u2.coins, 80, 'a lost bet pays nothing');
  assert.equal(Object.values(settled.state.predictions.u2)[0].status, 'lost');
  assert.equal(applySettle(settled.state, 'm1', match, 6000).settled, 0, 'paid once');
  assert.equal(applySettle(state, 'm1', { ...match, status: 'PENDING' }, 1).settled, 0); assert.equal(applySettle(state, 'm1', { ...match, lines: [] }, 1).settled, 0);
  const rich = applySettle({ ...fund(0), users: { u1: { coins: 0, xp: 380, level: 2 } }, predictions: { u1: { p: { id: 'p', status: 'open', scheduleId: 's1', pickTeamId: 'a', payout: 10, t1Id: 'a', t2Id: 'b' } } } }, 'm1', match, 1);
  assert.equal(levelForXp(405), 3); assert.equal(rich.state.users.u1.coins, 10 + 150, 'level 3 pays 150');
});

test('fixture start parsing: 12-hour times, no time means end of day, no date means none', () => {
  assert.equal(parseFixtureStart('2030-01-10', '6:30 pm'), new Date(2030, 0, 10, 18, 30).getTime());
  assert.equal(parseFixtureStart('2030-01-10', '12:05 am'), new Date(2030, 0, 10, 0, 5).getTime());
  assert.equal(parseFixtureStart('2030-01-10', ''), new Date(2030, 0, 10, 23, 59, 59).getTime()); assert.equal(parseFixtureStart('', '5:00'), null);
});

const roster = names => ({ players: Object.fromEntries(names.map((n, i) => [`p${i}`, { name: n }])) });
const lineup = (s, d1, d2) => [{ label: 'S1', players: [s] }, { label: 'D1', players: d1 }, { label: 'D2', players: d2 }];
test('a lineup is checked against its roster, and both locked valid lineups are revealed together', () => {
  const fx = { team1Id: 'a', team2Id: 'b' }, ta = roster(['A1', 'A2', 'A3', 'A4', 'A5']), tb = roster(['B1', 'B2', 'B3', 'B4', 'B5']);
  const subA = { lockedAt: 1, lineup: lineup('A1', ['A2', 'A3'], ['A4', 'A5']) }, subB = { lockedAt: 2, lineup: lineup('B1', ['B2', 'B3'], ['B4', 'B5']) };
  assert.deepEqual(validateLockedSubmission({ submission: subA, team: ta, teamId: 'a', scheduleId: 's1', fixture: fx }), []);
  assert.match(validateLockedSubmission({ submission: { lockedAt: 1, lineup: lineup('X', ['A2', 'A2'], ['A4', 'A5']) }, team: ta, teamId: 'a', scheduleId: 's1', fixture: fx }).join('|'), /(?=.*not on the submitting team roster)(?=.*more than one)/);
  const read = (submissions) => ({ fixture: fx, teams: { a: ta, b: tb }, submissions });
  const first = lineupPlan({ scheduleId: 's1', teamId: 'a', after: subA, read: read({ a: subA }), now: 10 });
  assert.deepEqual(first.map(o => o.path), ['koc_s3/lineupSubmissionMeta/s1/a'], 'one side locked: only the public summary');
  const both = lineupPlan({ scheduleId: 's1', teamId: 'b', after: subB, read: read({ a: subA, b: subB }), now: 10, id: () => 'id' });
  assert.ok(both.some(o => o.path === 'koc_s3/revealedLineups/s1-R10' && o.value.lineups.a.length === 3));
  assert.equal(both.filter(o => o.path.endsWith('/submissionStatus') && o.value === 'revealed').length, 4);
  const bad = lineupPlan({ scheduleId: 's1', teamId: 'a', after: { lockedAt: 1, lineup: [] }, read: read({ a: {} }), now: 10, id: () => 'id' });
  assert.ok(bad.some(o => o.path.endsWith('lineupSubmissions/s1/a/submissionStatus') && o.value === 'validation_failed'));
  assert.deepEqual(lineupPlan({ scheduleId: 's1', teamId: 'a', after: null, read: read({}), now: 1 }), [{ path: 'koc_s3/lineupSubmissionMeta/s1/a', value: null }]);
});

test('the server calls: place a bet, read the wallet, and settle when a result is written', async () => {
  const db = new PGlite(); await db.exec(fs.readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8')); const store = pgStore(db);
  await db.query("insert into raw.firebase_nodes (source, path, value) values ('po-bid', '/koc_s3/schedule', $1::jsonb), ('po-bid', '/koc_s3/teams', $2::jsonb)", [JSON.stringify({ s1: fixture }), JSON.stringify(teams)]);
  await store.put('koc/economy', 0, fund(100));
  const env = { readKoc: async p => (await db.query('select read_koc($1) v', [p])).rows[0].v, writeKoc: async ops => (await db.query('select write_koc($1::jsonb) v', [JSON.stringify(ops)])).rows[0].v };
  const user = { uid: 'u1', roles: ['player'] }, now = () => Date.UTC(2029, 0, 1), organiser = { uid: 'o', roles: ['organiser:koc'] };
  assert.equal((await runCallable('kocPlaceBet', { scheduleId: 's1', pickTeamId: 'a', stake: 40 }, user, store, { env, now })).payout, 80);
  assert.equal(await code(runCallable('kocPlaceBet', { scheduleId: 's1', pickTeamId: 'a', stake: 40 }, user, store, { env, now })), 'already-exists');
  assert.equal(await code(runCallable('kocPlaceBet', { scheduleId: 's1', pickTeamId: 'a', stake: 40 }, { uid: 'v', anonymous: true }, store, { env, now })), 'permission-denied');
  assert.equal((await runCallable('kocWallet', {}, user, store, { env })).user.coins, 60);
  await runCallable('kocWrite', { ops: [{ path: 'koc_s3/matches/m1', value: { t1Id: 'a', t2Id: 'b', scheduleId: 's1', status: 'APPROVED', lines: [{ setWins: { team1: 2, team2: 0 } }] } }] }, organiser, store, { env, now });
  const wallet = await runCallable('kocWallet', {}, user, store, { env });
  assert.equal(wallet.user.coins, 140); assert.equal(Object.values(wallet.predictions)[0].status, 'won');
});

test('the import turns KOC wallets and predictions into the economy document', async () => {
  const { economyDoc } = await import('../../scripts/postgres/state.mjs');
  assert.equal(economyDoc({ koc_s3: {} }), null);
  const doc = economyDoc({ masterPprcUsers: { u1: { email: 'a@b.c', coins: 120, xp: 30, level: 1 }, u2: { email: 'x@y.z' } }, walletTransactions: { u1: { k2: { type: 'debit', amount: 5, at: 2, ts: 9 }, k1: { type: 'credit', amount: 9, at: 1, ts: 8 } } }, predictions: { u1: { p1: { id: 'p1', status: 'open', ts: 3 } } } });
  assert.equal(doc.key, 'koc/economy'); assert.deepEqual(Object.keys(doc.state.users), ['u1']);
  assert.deepEqual(doc.state.transactions.u1.map(t => t.at), [1, 2]); assert.ok(!('ts' in doc.state.transactions.u1[0])); assert.deepEqual(doc.state.predictions.u1.p1, { id: 'p1', status: 'open' });
  assert.ok(!JSON.stringify(doc).includes('a@b.c'), 'no e-mail addresses in the wallet document');
});
