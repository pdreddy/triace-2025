import { rulesOf, DEFAULT_SEASON_NAME } from '@traice/core/tournament.js';

export const REQUIRED_FIELDS = ['settings', 'tierConfig', 'configRevision', 'tiers'];
export const LEAGUE_FIELDS = [
  'fixtures',
  'leagueRules',
  'season',
  'seasons',
  'schedules',
  'earlyBird',
  'calendar',
  'partnerPosts',
];

// Only copy public fields. Both the UI and its offline snapshot consume this model.
export function publicStateToApp(doc = {}, unavailable = []) {
  const state = {
    settings: doc.settings ?? null,
    tierConfig: doc.tierConfig ?? {},
    configRevision: doc.configRevision ?? 0,
    tiers: doc.tiers ?? {},
  };
  for (const key of LEAGUE_FIELDS) state[key] = doc[key] || undefined;
  return {
    ...state,
    legacySeasons: doc.season1 ? { s1: doc.season1 } : undefined,
    fixtures: state.fixtures || {},
    leagueRules: rulesOf(state),
    season: state.season || { name: DEFAULT_SEASON_NAME },
    seasons: state.seasons || {},
    schedules: state.schedules || {},
    unavailable: [...unavailable],
  };
}
