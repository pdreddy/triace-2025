import { document, save } from './database.js';
import { fail, id } from './auth.js';
import { kocResults } from './ratings.js';

export async function readKoc(db) {
  return { ...(await document(db, 'koc')), archive: await kocResults(db) };
}

function label(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 64)
    fail(400, 'Enter a name of up to 64 characters.');
  return value.trim();
}
function points(value, max) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max)
    fail(400, 'Choose a whole number within the available range.');
  return value;
}

// An organizer records the auction from the court. The revision protects
// against double submissions from two screens running the same event.
export async function manageKoc(db, payload, actor) {
  if (!actor?.admin) fail(403, 'Only organizers can change the competition.');
  const state = await document(db, 'koc', true);
  if (payload.version !== state.version)
    fail(409, 'The competition changed. Review the latest standings and try again.');
  const { action } = payload;
  if (action === 'season') {
    const name = label(payload.name);
    if (state.seasons.some((s) => s.name === name)) fail(400, 'Use a different season name.');
    state.seasons.unshift({ id: id(), name, teams: [], matches: [] });
  } else {
    const season = state.seasons.find((s) => s.id === payload.season);
    if (!season) fail(400, 'Choose a season.');
    const team = (key) => {
      const found = season.teams.find((t) => t.id === key);
      if (!found) fail(400, 'Choose a team.');
      return found;
    };
    if (action === 'team') {
      const name = label(payload.name);
      if (season.teams.some((t) => t.name === name)) fail(400, 'That team already exists.');
      season.teams.push({ id: id(), name, budget: points(payload.budget, 1000000), players: [] });
    } else if (action === 'sale') {
      const buyer = team(payload.team);
      const name = label(payload.name);
      if (season.teams.some((t) => t.players.some((p) => p.name.toLowerCase() === name.toLowerCase())))
        fail(400, 'This player is already on a team.');
      const price = points(payload.price, buyer.budget);
      buyer.players.push({ name, price });
      buyer.budget -= price;
    } else if (action === 'score') {
      const home = team(payload.home),
        away = team(payload.away);
      if (home === away) fail(400, 'Choose two different teams.');
      season.matches.unshift({
        id: id(),
        home_name: home.name,
        away_name: away.name,
        home: points(payload.homeScore, 99),
        away: points(payload.awayScore, 99),
      });
    } else fail(400, 'Unknown competition action.');
  }
  state.version++;
  await save(db, 'koc', state);
  return { version: state.version };
}
