// Reads the shared PPRC player data (public, no sign-in) from Supabase through read_public, which returns each node in the shape the screens expect.
// Nothing is written from the browser. The local demo serves its own copy of the data at /pprc-db (see scripts/demo-plugin.mjs).
import { createRpc, readPublic } from './supabaseReads.js';

const DEMO = import.meta.env.MODE === 'demo';
let rpc;
async function read(path) {
  if (!DEMO) return readPublic(rpc ||= createRpc(), path);
  const response = await fetch(`/pprc-db/${path}.json`);
  if (response.status === 404) throw new Error((await response.json().catch(() => ({}))).error || 'No local PPRC data.');
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'The player data is not readable yet.' : `Could not load player data (${response.status}).`);
  return response.json();
}

// The list is shared by the player directory, profile ranks, names on Champions and the admin screen, so it is
// downloaded once and reused for a few minutes (pass { fresh: true } after changing data).
const LIST_TTL = 5 * 60 * 1000;
let listCache = null;
export function fetchPlayerList({ fresh = false } = {}) {
  if (!fresh && listCache && Date.now() - listCache.at < LIST_TTL) return listCache.promise;
  const promise = read('pprcMaster/playerList').then(tree => Object.entries(tree || {}).map(([id, p]) => ({ id, ...p })));
  listCache = { at: Date.now(), promise };
  promise.catch(() => { if (listCache?.promise === promise) listCache = null; }); // never cache a failure
  return promise;
}
export async function fetchPlayer(id) {
  const [info, rating, recent, years] = await Promise.all([read(`pprcMaster/players/${id}`), read(`pprcMaster/ratings/${id}`), read(`pprcMaster/recent/${id}`), read(`pprcMaster/historyYears/${id}`)]);
  return info ? { id, info, rating, recent: recent || [], years: years || {} } : null;
}
// One calendar year of a player's matches, newest first.
export async function fetchYear(id, year) {
  const items = Object.values((await read(`pprcMaster/ratingHistory/${id}/${year}`)) || {});
  return items.sort((a, b) => b.ts - a.ts || String(b.matchId).localeCompare(String(a.matchId)));
}
