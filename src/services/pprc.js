import { playerProfile } from '../models/player.js';
async function read(path) {
  const response = await fetch('/pprc-db/' + path + '.json');
  if (!response.ok)
    throw new Error(
      [401, 403].includes(response.status)
        ? 'The player data is not readable yet.'
        : 'Could not load player data.',
    );
  return response.json();
}

// The list is shared by the player directory, profile ranks, names on Champions and the admin screen, so it is
// downloaded once and reused for a few minutes (pass { fresh: true } after changing data).
const LIST_TTL = 5 * 60 * 1000;
let listCache = null;
export function fetchPlayerList({ fresh = false } = {}) {
  if (!fresh && listCache && Date.now() - listCache.at < LIST_TTL) return listCache.promise;
  const promise = read('pprcMaster/playerList').then((tree) =>
    Object.entries(tree || {}).map(([id, p]) => ({ id, ...p })),
  );
  listCache = { at: Date.now(), promise };
  promise.catch(() => {
    if (listCache?.promise === promise) listCache = null;
  }); // never cache a failure
  return promise;
}
export async function fetchPlayer(id) {
  if (import.meta.env.MODE !== 'demo') {
    const response = await fetch('/api/profile?id=' + encodeURIComponent(id));
    if (!response.ok) throw new Error('Could not load player profile.');
    return playerProfile(id, await response.json());
  }
  const [info, rating, recent, years] = await Promise.all([
    read(`pprcMaster/players/${id}`),
    read(`pprcMaster/ratings/${id}`),
    read(`pprcMaster/recent/${id}`),
    read(`pprcMaster/historyYears/${id}`),
  ]);
  return playerProfile(id, { info, rating, recent, years });
}
// One calendar year of a player's matches, newest first.
export async function fetchYear(id, year) {
  const items = Object.values((await read(`pprcMaster/ratingHistory/${id}/${year}`)) || {});
  return items.sort((a, b) => b.ts - a.ts || String(b.matchId).localeCompare(String(a.matchId)));
}
