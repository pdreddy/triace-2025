export function playerProfile(id, { info, rating, recent, years }) {
  return info ? { id, info, rating, recent: recent || [], years: years || {} } : null;
}
