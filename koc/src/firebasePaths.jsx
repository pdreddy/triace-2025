const CURRENT_SEASON_ROOT = 'koc_s3';

const seasonPath = (child) => `${CURRENT_SEASON_ROOT}/${child}`;

// Firebase RTDB paths are centralized here so current-season data and legacy archives stay separated.
export const PATHS = {
  teams: seasonPath('teams'),
  matches: seasonPath('matches'),
  playerRatings: seasonPath('playerRatings'),
  admin: seasonPath('admin'),
  adminUsers: seasonPath('adminUsers'),
  schedule: seasonPath('schedule'),
  settings: seasonPath('settings'),
  standings: seasonPath('standings'),
  pprcRatings: seasonPath('pprcRatings'),
  playerHistory: seasonPath('playerHistory'),
  teamHistory: seasonPath('teamHistory'),
  playerMatchups: seasonPath('playerMatchups'),
  teamMatchups: seasonPath('teamMatchups'),
  playerEligibility: seasonPath('playerEligibility'),
  cachedSummaries: seasonPath('cachedSummaries'),
  auditLogs: seasonPath('auditLogs'),
  lineupSubmissions: seasonPath('lineupSubmissions'),
  lineupSubmissionMeta: seasonPath('lineupSubmissionMeta'),
  revealedLineups: seasonPath('revealedLineups'),
  lineupUnlocks: seasonPath('lineupUnlocks'),
  lineupDeletes: seasonPath('lineupDeletes'),
  koc2db: 'KOC2DB',
  season1: 'KOC2DBPONEW'
};

// Account/identity data lives OUTSIDE the season namespace because user accounts,
// player profiles, and claims persist across seasons. Kept in a single map so the
// onboarding + claim + future wallet/rewards modules share one source of truth.
export const ACCOUNT_PATHS = {
  masterUsers: 'masterPprcUsers',
  players: 'players',
  playerClaims: 'playerClaims',
  // name-key → who claimed this existing roster identity (one claim per player)
  claimedRosters: 'claimedRosters',
  claimRequests: 'claimRequests',
  playerAliases: 'playerAliases',
  playerSearchIndex: 'playerSearchIndex',
  // Canonical singles/doubles UTR per person (name-keyed), synced from signups
  // and claims — the master seed rating for future tournaments.
  ratingsMaster: 'ratingsMaster',
  // Lightweight existence indexes for duplicate detection (no PII beyond a key).
  phoneIndex: 'accountIndex/phone',
  emailIndex: 'accountIndex/email'
};
