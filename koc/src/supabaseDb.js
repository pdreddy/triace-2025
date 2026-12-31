// The part of Firebase's Realtime Database API that the KOC screens use for season data, served from Supabase instead:
// ref, child, get, onValue, set, update, remove, push, runTransaction, serverTimestamp, query + orderByChild/equalTo/limitToLast/endBefore.
// Reads go to read_koc (src/services/supabaseReads.js), writes to the kocWrite call. Account and player records go through the checked kocRead and kocWrite
// calls; wallets and predictions (walletTransactions, predictions) have their own calls and are not here: they throw, so a screen that still needs them is found by the tests, not by a user.
// Differences from Firebase, on purpose: values refresh by polling (15 s and after your own writes), and runTransaction is read-then-write,
// not atomic (fine for a single organiser editing; do not use it for counters many people change at once).
const clean = path => String(path ?? '').split('/').filter(Boolean).join('/');
const stamp = value => (value && typeof value === 'object' ? (value['.sv'] === 'timestamp' ? Date.now() : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stamp(v)]))) : value);
export const serverTimestamp = () => ({ '.sv': 'timestamp' });
let counter = 0;
const pushKey = () => `-${Date.now().toString(36)}${(counter++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`;

const snapshot = (path, value) => ({
  key: clean(path).split('/').pop() || null,
  val: () => (value === undefined ? null : value),
  exists: () => value !== null && value !== undefined,
  child: sub => snapshot(`${path}/${clean(sub)}`, clean(sub).split('/').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), value) ?? null),
  forEach(fn) { for (const [k, v] of Object.entries(value && typeof value === 'object' ? value : {})) if (fn(snapshot(`${path}/${k}`, v)) === true) return true; return false; }
});

const ACCOUNTS = 'masterPprcUsers|players|playerSearchIndex|playerClaims|claimedRosters|claimRequests|playerAliases|ratingsMaster|playerAdmin';
const ROOTS = new RegExp(`^(koc_s3|KOC2DB|KOC2DBPONEW|${ACCOUNTS})(/|$)`), WRITABLE = new RegExp(`^(koc_s3|${ACCOUNTS})/[^/]+`);
export function createDb({ reads, write }) {
  const must = path => { const p = clean(path); if (!ROOTS.test(p)) throw new Error(`“${p || '/'}” is not on Supabase yet (only KOC season, account and player data are).`); return p; };
  const mustWrite = path => { const p = must(path); if (!WRITABLE.test(p)) throw new Error(`Cannot write “${p}”: only paths inside koc_s3 and the account and player records.`); return p; };
  const refOf = path => ({ path: clean(path), constraints: [] });
  const queryOf = (ref, constraint) => ({ path: ref.path, constraints: [...(ref.constraints || []), constraint] });
  const applyQuery = (ref, value) => {
    if (!ref.constraints?.length || !value || typeof value !== 'object') return value;
    let entries = Object.entries(value);
    for (const c of ref.constraints) {
      const field = entries.orderField;
      if (c.type === 'orderByChild') { const f = c.field; entries = entries.sort((a, b) => (a[1]?.[f] ?? 0) > (b[1]?.[f] ?? 0) ? 1 : (a[1]?.[f] ?? 0) < (b[1]?.[f] ?? 0) ? -1 : 0); entries.orderField = f; }
      else if (c.type === 'equalTo') { const f = field; entries = Object.assign(entries.filter(([, v]) => v?.[f] === c.value), { orderField: f }); }
      else if (c.type === 'endBefore') { const f = field; entries = Object.assign(entries.filter(([, v]) => (v?.[f] ?? 0) < c.value), { orderField: f }); }
      else if (c.type === 'limitToLast') { const f = field; entries = Object.assign(entries.slice(-c.n), { orderField: f }); }
    }
    return Object.fromEntries(entries);
  };
  const api = {
    ref: (_db, path = '') => refOf(path),
    child: (parent, sub) => refOf(`${parent.path}/${clean(sub)}`),
    query: (ref, ...constraints) => constraints.reduce(queryOf, ref),
    orderByChild: field => ({ type: 'orderByChild', field }), equalTo: value => ({ type: 'equalTo', value }),
    endBefore: value => ({ type: 'endBefore', value }), limitToLast: n => ({ type: 'limitToLast', n }),
    serverTimestamp,
    async get(ref) { return snapshot(ref.path, applyQuery(ref, await reads.get(must(ref.path)))); },
    onValue(ref, callback, onError) { return reads.subscribe(must(ref.path), value => callback(snapshot(ref.path, applyQuery(ref, value))), onError); },
    async set(ref, value) { await write([{ path: mustWrite(ref.path), value: stamp(value) }]); },
    async remove(ref) { await write([{ path: mustWrite(ref.path), value: null }]); },
    async update(ref, values) {   // keys may be paths ("a/b"), as in Firebase's multi-path update
      const base = mustWrite(ref.path); await write(Object.entries(values).map(([key, value]) => ({ path: `${base}/${clean(key)}`, value: stamp(value) })));
    },
    async push(ref, value) { const child = refOf(`${ref.path}/${pushKey()}`); if (value !== undefined) await api.set(child, value); return child; },
    async runTransaction(ref, update) {
      const current = await reads.get(mustWrite(ref.path)), next = update(current ?? null);
      if (next === undefined) return { committed: false, snapshot: snapshot(ref.path, current ?? null) };
      await api.set(ref, next); return { committed: true, snapshot: snapshot(ref.path, stamp(next)) };
    }
  };
  return api;
}
