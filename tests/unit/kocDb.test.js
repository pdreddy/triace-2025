import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../koc/src/supabaseDb.js';

function fake(tree = {}) {
  const get = path => path.split('/').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), tree) ?? null, written = [];
  return { written, db: createDb({ reads: { get: async p => structuredClone(get(p)), subscribe: (p, cb) => { Promise.resolve().then(() => cb(structuredClone(get(p)))); return () => {}; } }, write: async ops => { written.push(...ops); } }) };
}

test('get and onValue give Firebase-style snapshots', async () => {
  const { db } = fake({ koc_s3: { teams: { t1: { name: 'Aces', pts: 3 }, t2: { name: 'Bees', pts: 1 } } } });
  const snap = await db.get(db.ref(null, 'koc_s3/teams'));
  assert.equal(snap.exists(), true); assert.equal(snap.val().t1.name, 'Aces'); assert.equal(snap.child('t2/name').val(), 'Bees');
  const keys = []; snap.forEach(c => { keys.push(c.key); }); assert.deepEqual(keys, ['t1', 't2']);
  assert.equal((await db.get(db.ref(null, 'koc_s3/nothing'))).exists(), false);
  const seen = await new Promise(resolve => db.onValue(db.child(db.ref(null, 'koc_s3'), 'teams/t1'), s => resolve(s.val())));
  assert.deepEqual(seen, { name: 'Aces', pts: 3 });
});

test('writes become kocWrite changes: set, remove, multi-path update, push and timestamps', async () => {
  const { db, written } = fake();
  const base = db.ref(null, 'koc_s3/teams');
  await db.set(db.child(base, 't1'), { name: 'Aces', at: db.serverTimestamp() });
  assert.equal(written[0].path, 'koc_s3/teams/t1'); assert.equal(typeof written[0].value.at, 'number');
  await db.update(base, { 't1/pts': 4, 't2': null });
  assert.deepEqual(written.slice(1), [{ path: 'koc_s3/teams/t1/pts', value: 4 }, { path: 'koc_s3/teams/t2', value: null }]);
  await db.remove(db.child(base, 't1'));
  assert.deepEqual(written.at(-1), { path: 'koc_s3/teams/t1', value: null });
  const a = await db.push(db.ref(null, 'koc_s3/auditLogs'), { x: 1 }), b = await db.push(db.ref(null, 'koc_s3/auditLogs'), { x: 2 });
  assert.match(a.path, /^koc_s3\/auditLogs\/-/); assert.ok(a.path < b.path, 'push keys sort in the order they were made');
});

test('queries filter and order on the fetched node', async () => {
  const { db } = fake({ koc_s3: { matches: { m1: { week: 1, t1Id: 'a' }, m2: { week: 2, t1Id: 'b' }, m3: { week: 3, t1Id: 'a' } } } });
  const ref = db.ref(null, 'koc_s3/matches');
  assert.deepEqual(Object.keys((await db.get(db.query(ref, db.orderByChild('t1Id'), db.equalTo('a')))).val()), ['m1', 'm3']);
  assert.deepEqual(Object.keys((await db.get(db.query(ref, db.orderByChild('week'), db.limitToLast(2)))).val()), ['m2', 'm3']);
  assert.deepEqual(Object.keys((await db.get(db.query(ref, db.orderByChild('week'), db.endBefore(3), db.limitToLast(1)))).val()), ['m2']);
});

test('a transaction reads then writes; returning undefined cancels; paths outside KOC season data are refused', async () => {
  const { db, written } = fake({ koc_s3: { settings: { count: 2 } } });
  const ref = db.ref(null, 'koc_s3/settings/count');
  assert.equal((await db.runTransaction(ref, n => n + 1)).snapshot.val(), 3); assert.deepEqual(written[0], { path: 'koc_s3/settings/count', value: 3 });
  assert.equal((await db.runTransaction(ref, () => undefined)).committed, false);
  await assert.rejects(db.get(db.ref(null, 'walletTransactions/u1')), /not on Supabase yet/);
  await assert.rejects(db.set(db.ref(null, 'predictions/u1/p1'), 1), /not on Supabase yet/);
  await assert.rejects(db.set(db.ref(null, 'KOC2DB/teams/x'), 1), /only paths inside koc_s3/);
  await assert.rejects(db.set(db.ref(null, 'koc_s3'), {}), /only paths inside koc_s3/);
  await db.set(db.ref(null, 'players/p1'), { ownerUid: 'u1' });
});
