// Reads from Supabase in the shapes the screens expect: public tournament and ladder state, and the PPRC player data.
// A save refreshes every active read at once (refreshAll); otherwise they refresh every 15 s and when the tab comes back.
import { rulesOf, DEFAULT_SEASON_NAME } from '@traice/core/tournament.js';

const env = import.meta.env ?? {};
const ROOT = 'traice2_0', LEAGUE_KEYS = ['fixtures', 'leagueRules', 'season', 'seasons', 'schedules', 'earlyBird', 'calendar', 'partnerPosts'];

// PostgREST's rpc interface: POST /rest/v1/rpc/<function> with the function's arguments as JSON.
export function createRpc({ url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY, fetchImpl = (...args) => fetch(...args) } = {}) {
  if (!url || !key) throw new Error('Supabase setup is missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  const base = url.replace(/\/$/, '');
  return async (fn, args = {}) => {
    const response = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'The data is not readable yet.' : `Could not load data (${response.status}).`);
    return response.json();
  };
}

// One PPRC node (null when absent).
export const readPublic = (rpc, path) => rpc('read_public', { p_path: path });

// The document public_state returns -> what the app's public subscription hands the screens.
export function publicStateToApp(doc = {}) {
  const state = { settings: doc.settings ?? null, tierConfig: doc.tierConfig ?? {}, configRevision: doc.configRevision ?? 0, tiers: doc.tiers ?? {} };
  for (const key of LEAGUE_KEYS) state[key] = doc[key] || undefined;
  return { ...state, legacySeasons: doc.season1 ? { s1: doc.season1 } : undefined, fixtures: state.fixtures || {}, leagueRules: rulesOf(state), season: state.season || { name: DEFAULT_SEASON_NAME }, seasons: state.seasons || {}, schedules: state.schedules || {}, unavailable: [] };
}
export const valueAt = (doc, path) => String(path).split('/').filter(Boolean).reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), doc) ?? null;

// Poll now, every `intervalMs`, and when the tab comes back; call apply only when the data changed. Returns the unsubscribe function.
const refreshers = new Set();
// After the person's own save, every active read refreshes at once, so a change shows immediately instead of at the next poll.
export const refreshAll = () => refreshers.forEach(refresh => refresh());
export function poll(load, apply, onError, intervalMs) {
  let stopped = false, last;
  const run = async () => {
    try { const value = await load(); if (stopped) return; const text = JSON.stringify(value ?? null); if (text !== last) { last = text; apply(value); } }
    catch (error) { if (!stopped) onError(error); }
  };
  const onVisible = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') run(); };
  refreshers.add(run); run();
  const timer = setInterval(onVisible, intervalMs);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
  return () => { stopped = true; refreshers.delete(run); clearInterval(timer); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible); };
}

export function createSupabaseReads({ rpc = createRpc(), intervalMs = 15000 } = {}) {
  return {
    subscribePublic(callback, onError = () => {}) { return poll(() => rpc('public_state', { p_key: ROOT }), doc => callback(publicStateToApp(doc)), onError, intervalMs); },
    subscribeLadder(path, callback, onError = () => {}) { return poll(() => rpc('public_state', { p_key: `${ROOT}/ladder` }), doc => callback(valueAt(doc, path)), onError, intervalMs); }
  };
}


// KOC's copied season data, read like Firebase's get/onValue: a path in, the node out (null when missing).
export function createKocReads({ rpc = createRpc(), intervalMs = 15000 } = {}) {
  const path = value => String(value).replace(/^\/+/, '');
  return {
    get: value => rpc('read_koc', { p_path: path(value) }),
    subscribe(value, callback, onError = () => {}) { return poll(() => rpc('read_koc', { p_path: path(value) }), callback, onError, intervalMs); }
  };
}
