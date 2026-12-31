// Resolves a match record's team references using current `teams` map.
// Prefers stored t1Id/t2Id; falls back to name/abbr lookup for legacy records.

export function normalizeTeamToken(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const TEAM_ABBR_ALIASES = {
  dnc: 'dc',
  dallaschargers: 'dc'
};

function canonicalTeamToken(value) {
  const token = normalizeTeamToken(value).replace(/\s+/g, '');
  return TEAM_ABBR_ALIASES[token] || token;
}

export function resolveMatchTeams(match, teams) {
  if (!match || !teams) return { team1: null, team2: null };
  const teamList = Object.values(teams || {});
  const byId = (id) => id && teams[id] ? teams[id] : null;
  const byName = (name, abbr) => {
    const nameToken = normalizeTeamToken(name);
    const abbrToken = normalizeTeamToken(abbr);
    const canonicalNameToken = canonicalTeamToken(name);
    const canonicalAbbrToken = canonicalTeamToken(abbr);
    if (!nameToken && !abbrToken) return null;
    return teamList.find(team => {
      const teamNameToken = normalizeTeamToken(team?.name);
      const teamAbbrToken = normalizeTeamToken(team?.abbreviation);
      const canonicalTeamNameToken = canonicalTeamToken(team?.name);
      const canonicalTeamAbbrToken = canonicalTeamToken(team?.abbreviation);
      return (nameToken && teamNameToken === nameToken)
        || (nameToken && teamNameToken.startsWith(nameToken))
        || (nameToken && teamAbbrToken === nameToken)
        || (abbrToken && teamAbbrToken === abbrToken)
        || (canonicalNameToken && (canonicalTeamNameToken === canonicalNameToken || canonicalTeamNameToken.startsWith(canonicalNameToken) || canonicalTeamAbbrToken === canonicalNameToken))
        || (canonicalAbbrToken && canonicalTeamAbbrToken === canonicalAbbrToken);
    }) || null;
  };
  const team1 = byId(match.t1Id) || byName(match.t1, match.t1Abbr) || null;
  const team2 = byId(match.t2Id) || byName(match.t2, match.t2Abbr) || null;
  return { team1, team2 };
}

function fallbackName(name, abbr) {
  if (abbr === 'RR') return 'Rudra Racquets';
  return name || 'Unknown';
}

export function matchTeamNames(match, teams) {
  const { team1, team2 } = resolveMatchTeams(match, teams);
  return {
    t1Name: team1 ? team1.name : fallbackName(match.t1, match.t1Abbr),
    t2Name: team2 ? team2.name : fallbackName(match.t2, match.t2Abbr),
    t1Abbr: team1 ? team1.abbreviation : (match.t1Abbr || '?'),
    t2Abbr: team2 ? team2.abbreviation : (match.t2Abbr || '?'),
    team1Id: team1 ? team1.id : match.t1Id,
    team2Id: team2 ? team2.id : match.t2Id
  };
}

// Winner: prefer winnerId; fallback to comparing win (name) to resolved teams
export function matchWinnerId(match, teams) {
  if (match.winnerId) return match.winnerId;
  const { team1, team2 } = resolveMatchTeams(match, teams);
  const winToken = normalizeTeamToken(match.win);
  if (winToken && team1 && normalizeTeamToken(team1.name).startsWith(winToken)) return team1.id;
  if (winToken && team2 && normalizeTeamToken(team2.name).startsWith(winToken)) return team2.id;
  return null;
}

// Court winner: prefer stored set wins so doubles match tiebreak courts such as
// 3-4, 4-3, 10-5 (stored as a 1-0 deciding set) are not treated as tied just
// because match-tiebreak points are excluded from game totals.
export function lineWinnerSide(line, match = {}) {
  const setWins1 = Number(line?.setWins?.team1);
  const setWins2 = Number(line?.setWins?.team2);
  if (setWins1 > setWins2) return 1;
  if (setWins2 > setWins1) return 2;
  const winnerToken = normalizeTeamToken(line?.winner);
  const canonicalWinnerToken = canonicalTeamToken(line?.winner);
  const matchTeam1Token = normalizeTeamToken(match?.t1 || match?.t1Name || match?.t1Abbr);
  const matchTeam2Token = normalizeTeamToken(match?.t2 || match?.t2Name || match?.t2Abbr);
  const canonicalMatchTeam1Token = canonicalTeamToken(match?.t1 || match?.t1Name || match?.t1Abbr);
  const canonicalMatchTeam2Token = canonicalTeamToken(match?.t2 || match?.t2Name || match?.t2Abbr);
  if (winnerToken && matchTeam1Token && (winnerToken === matchTeam1Token || matchTeam1Token.startsWith(winnerToken) || winnerToken === normalizeTeamToken(match?.t1Abbr) || canonicalWinnerToken === canonicalMatchTeam1Token)) return 1;
  if (winnerToken && matchTeam2Token && (winnerToken === matchTeam2Token || matchTeam2Token.startsWith(winnerToken) || winnerToken === normalizeTeamToken(match?.t2Abbr) || canonicalWinnerToken === canonicalMatchTeam2Token)) return 2;
  const g1 = Number(line?.g1) || 0;
  const g2 = Number(line?.g2) || 0;
  if (g1 > g2) return 1;
  if (g2 > g1) return 2;
  return null;
}
