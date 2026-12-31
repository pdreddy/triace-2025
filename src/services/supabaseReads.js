// Reads from Supabase in exactly the shapes the Firebase service returns, so no screen changes. Phase B of docs/SUPABASE_APP.md: reads only.
// Turned on with VITE_DATA_SOURCE=supabase (plus VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). Writes still go to Firebase, so what
// the app shows is the last migration, not live edits: this is for comparing the two sources, not for running a tournament.
import { rulesOf, DEFAULT_SEASON_NAME } from '@traice/core/tournament.js';

const env = import.meta.env ?? {};
export const usingSupabase = () => env.VITE_DATA_SOURCE === 'supabase';
const ROOT = 'traice2_0', LEAGUE_KEYS = ['fixtures', 'leagueRules', 'season', 'seasons', 'schedules', 'earlyBird', 'calendar', 'partnerPosts'];

// PostgREST's rpc interface: POST /rest/v1/rpc/<function> with the function's arguments as JSON.
export function createRpc({ url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY, fetchImpl = (...args) => fetch(...args) } = {}) {
  if (!url || !key) throw new Error('Supabase setup is missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or set VITE_DATA_SOURCE=firebase.');
  const base = url.replace(/\/$/, '');
  return async (fn, args = {}) => {
    const response = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'The data is not readable yet.' : `Could not load data (${response.status}).`);
    return response.json();
  };
}

// One PPRC node, as Firebase's REST read gives it (null when absent).
export const readPublic = (rpc, path) => rpc('read_public', { p_path: path });

// The document public_state returns -> what Firebase's subscribePublic hands the app.
export function publicStateToApp(doc = {}) {
  const state = { settings: doc.settings ?? null, tierConfig: doc.tierConfig ?? {}, configRevision: doc.configRevision ?? 0, tiers: doc.tiers ?? {} };
  for (const key of LEAGUE_KEYS) state[key] = doc[key] || undefined;
  return { ...state, legacySeasons: doc.season1 ? { s1: doc.season1 } : undefined, fixtures: state.fixtures || {}, leagueRules: rulesOf(state), season: state.season || { name: DEFAULT_SEASON_NAME }, seasons: state.seasons || {}, schedules: state.schedules || {}, unavailable: [] };
}
export const valueAt = (doc, path) => String(path).split('/').filter(Boolean).reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), doc) ?? null;

// Poll now, every `intervalMs`, and when the tab comes back; call apply only when the data changed. Returns the unsubscribe function.
function poll(load, apply, onError, intervalMs) {
  let stopped = false, last;
  const run = async () => {
    try { const value = await load(); if (stopped) return; const text = JSON.stringify(value ?? null); if (text !== last) { last = text; apply(value); } }
    catch (error) { if (!stopped) onError(error); }
  };
  const onVisible = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') run(); };
  run();
  const timer = setInterval(onVisible, intervalMs);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
  return () => { stopped = true; clearInterval(timer); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible); };
}

export function createSupabaseReads({ rpc = createRpc(), intervalMs = 15000 } = {}) {
  return {
    subscribePublic(callback, onError = () => {}) { return poll(() => rpc('public_state', { p_key: ROOT }), doc => callback(publicStateToApp(doc)), onError, intervalMs); },
    subscribeLadder(path, callback, onError = () => {}) { return poll(() => rpc('public_state', { p_key: `${ROOT}/ladder` }), doc => callback(valueAt(doc, path)), onError, intervalMs); }
  };
}

// The Firebase service with its reads replaced; everything else (sign-in, every write) is untouched.
export const withSupabaseReads = (firebaseService, reads = createSupabaseReads()) => ({ ...firebaseService, ...reads, mode: 'Firebase sign-in and writes, Supabase reads (trial: shows the last migration)' });
