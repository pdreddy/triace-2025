// The live app state (Firebase's traice2_0 tree) as the documents the Supabase functions work on.
const ROOT = 'traice2_0';

// The ladder is mutated on its own in the Cloud Functions, so it is its own document; everything else stays together under the root.
export function splitState(tree, root = ROOT) {
  const live = tree?.[root];
  if (!live || typeof live !== 'object') return [];
  const { ladder, ...rest } = live;
  return [{ key: root, state: rest }, ...(ladder ? [{ key: `${root}/ladder`, state: ladder }] : [])];
}

// Once the app writes to Supabase, Firebase is no longer the truth: a rerun of the migration must not overwrite live documents.
// So existing documents are kept unless `replace` is set; the result says what was loaded and what was kept.
export async function loadAppState(client, docs, { replace = false } = {}) {
  const loaded = [], kept = [];
  for (const { key, state } of docs) {
    const { rows } = await client.query('select 1 from app_state where key = $1', [key]);
    if (rows.length && !replace) { kept.push(key); continue; }
    await client.query('insert into app_state (key, state, revision) values ($1, $2::jsonb, 1) on conflict (key) do update set state = excluded.state, revision = app_state.revision + 1, updated_at = now()', [key, JSON.stringify(state)]);
    loaded.push(key);
  }
  return { loaded, kept };
}

// KOC's coins, XP and predictions (masterPprcUsers, walletTransactions, predictions) as the `koc/economy` document (@pprc/core/kocEconomy.js).
// Keys are the Firebase uids, which moved accounts keep as legacy_uid. Returns null when the export has none of them.
export function economyDoc(tree) {
  const users = tree?.masterPprcUsers, wallet = tree?.walletTransactions, predictions = tree?.predictions;
  if (!users && !wallet && !predictions) return null;
  const doc = { users: {}, transactions: {}, predictions: {} };
  for (const [uid, user] of Object.entries(users || {})) if (user && typeof user === 'object' && (user.coins !== undefined || user.xp !== undefined))
    doc.users[uid] = { coins: Number(user.coins) || 0, xp: Number(user.xp) || 0, level: Number(user.level) || 1, updatedAt: Number(user.updatedAt) || 0, ...(user.lastBonusAt ? { lastBonusAt: Number(user.lastBonusAt) } : {}), ...(user.badges && typeof user.badges === 'object' ? { badges: user.badges } : {}) };
  for (const [uid, list] of Object.entries(wallet || {})) doc.transactions[uid] = Object.values(list || {}).map(({ ts, ...t }) => t).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-200);
  for (const [uid, list] of Object.entries(predictions || {})) doc.predictions[uid] = Object.fromEntries(Object.entries(list || {}).map(([id, { ts, ...p }]) => [id, p]));
  doc.redemptions = Object.fromEntries(Object.entries(tree?.rewardRedemptions || {}).map(([uid, list]) => [uid, Object.fromEntries(Object.entries(list || {}).map(([id, { ts, ...r }]) => [id, r]))]));
  return { key: 'koc/economy', state: doc };
}
