import { DEFAULT_ELIGIBILITY_RULES, normalizeEligibilityRules } from '../../utils/eligibilityRules';
import { resolveMatchTeams } from '../../utils/matchTeams';

export function formatDate(iso) {
  if (!iso) return 'TBD';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function fixtureTeams(item, teams) {
  return { team1: teams?.[item.team1Id], team2: teams?.[item.team2Id] };
}

export function pairKey(a, b) {
  return [a, b].filter(Boolean).sort().join('|');
}

export const LINEUP_ROLE_SLOTS = [
  { code: 'S1', label: 'Singles' },
  { code: 'D1', label: 'Doubles 1 player A' },
  { code: 'D1', label: 'Doubles 1 player B' },
  { code: 'D2', label: 'Doubles 2 player A' },
  { code: 'D2', label: 'Doubles 2 player B' }
];

// Playoffs play 7 lines: 3 singles + the same 2 doubles pairs (each pair still
// plays its opponent's D1 and D2 pair, so doubles stays at 4 lines).
export const PLAYOFF_LINEUP_ROLE_SLOTS = [
  { code: 'S1', label: 'Singles 1' },
  { code: 'S2', label: 'Singles 2' },
  { code: 'S3', label: 'Singles 3' },
  { code: 'D1', label: 'Doubles 1 player A' },
  { code: 'D1', label: 'Doubles 1 player B' },
  { code: 'D2', label: 'Doubles 2 player A' },
  { code: 'D2', label: 'Doubles 2 player B' }
];

// Distinct from the legacy "!item.group" exemption used elsewhere for one-off
// fixtures — this specifically flags a generated playoff match (7-line format).
export function isPlayoffFixture(item) {
  return item?.group === 'PLAYOFF' || item?.matchType === 'playoff';
}

export function lineupSlotsFor(item) {
  return isPlayoffFixture(item) ? PLAYOFF_LINEUP_ROLE_SLOTS : LINEUP_ROLE_SLOTS;
}

export function lineupLabelsFor(item) {
  const seen = [];
  lineupSlotsFor(item).forEach(slot => { if (!seen.includes(slot.code)) seen.push(slot.code); });
  return seen;
}

export const LINEUP_STATUS = {
  notSubmitted: { label: '🟢 Not Submitted', className: 'lineup-status not-submitted' },
  submitted: { label: '🟡 Submitted & Locked', className: 'lineup-status submitted' },
  waiting: { label: '🔵 Waiting for Opponent', className: 'lineup-status waiting' },
  yourTurn: { label: '🟠 Waiting for Your Lineup', className: 'lineup-status your-turn' },
  revealed: { label: '🟣 Revealed', className: 'lineup-status revealed' },
  completed: { label: '⚫ Completed', className: 'lineup-status completed' }
};

export function timeLabel(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function dateTimeLabel(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric' }).replace(',', '') + ' at ' + new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function selectedNames(team, selected = [], slots = LINEUP_ROLE_SLOTS) {
  return slots.map((_, idx) => team?.players?.[Number(selected[idx])]?.name || '');
}

export function buildDashboardLineupLines(names, slots = LINEUP_ROLE_SLOTS) {
  const order = [];
  const byCode = new Map();
  slots.forEach((slot, idx) => {
    if (!byCode.has(slot.code)) { byCode.set(slot.code, []); order.push(slot.code); }
    byCode.get(slot.code).push(names[idx]);
  });
  return order.map(code => ({ label: code, players: (byCode.get(code) || []).filter(Boolean) }));
}

function eligibilityPlayerKey(teamId, playerName) {
  return `${teamId || ''}:${String(playerName || '').trim().toLowerCase()}`;
}

function eligibilityPairKey(teamId, names) {
  return `${teamId || ''}:${[...(names || [])].map(name => String(name || '').trim().toLowerCase()).sort().join('|')}`;
}

function buildExistingEligibility(matches, teams) {
  const playerDays = new Map();
  const partnerDays = new Map();
  (matches || []).forEach(match => {
    if (match.status && match.status !== 'APPROVED' && match.status !== 'approved') return;
    const { team1, team2 } = resolveMatchTeams(match, teams);
    if (!team1 || !team2) return;
    const matchPlayers = new Map();
    const matchPairs = new Set();
    (match.lines || []).forEach(line => {
      const type = line.type === 'singles' ? 'singles' : 'doubles';
      [[team1, line.players?.team1 || []], [team2, line.players?.team2 || []]].forEach(([lineTeam, names]) => {
        names.forEach(name => {
          const key = eligibilityPlayerKey(lineTeam.id, name);
          const row = matchPlayers.get(key) || { teamId: lineTeam.id, name, singles: false, doubles: false };
          if (type === 'singles') row.singles = true;
          if (type === 'doubles') row.doubles = true;
          matchPlayers.set(key, row);
        });
        if (type === 'doubles' && names.length === 2) matchPairs.add(eligibilityPairKey(lineTeam.id, names));
      });
    });
    matchPlayers.forEach(row => {
      const key = eligibilityPlayerKey(row.teamId, row.name);
      const previous = playerDays.get(key) || { totalMatchDays: 0, singlesDays: 0, doublesDays: 0 };
      playerDays.set(key, {
        totalMatchDays: previous.totalMatchDays + 1,
        singlesDays: previous.singlesDays + (row.singles ? 1 : 0),
        doublesDays: previous.doublesDays + (row.doubles ? 1 : 0)
      });
    });
    matchPairs.forEach(pk => partnerDays.set(pk, (partnerDays.get(pk) || 0) + 1));
  });
  return { playerDays, partnerDays };
}

// Doubles pairs play both their Doubles and Reverse Doubles court (2 lines);
// singles slots (1 for round robin, 3 for playoffs) each play a single line.
function eligibilityLinesFromSlots(names, slots) {
  const byCode = new Map();
  slots.forEach((slot, idx) => {
    if (!byCode.has(slot.code)) byCode.set(slot.code, []);
    byCode.get(slot.code).push(names[idx]);
  });
  const lines = [];
  byCode.forEach((playerNames, code) => {
    const players = playerNames.filter(Boolean);
    if (players.length === 0) return;
    const isSingles = code.startsWith('S');
    lines.push({ type: isSingles ? 'singles' : 'doubles', players });
    if (!isSingles) lines.push({ type: 'doubles', players });
  });
  return lines;
}

function captainLineupEligibilityErrors(team, names, matches, teams, eligibilityRules = DEFAULT_ELIGIBILITY_RULES, slots = LINEUP_ROLE_SLOTS) {
  const rules = normalizeEligibilityRules(eligibilityRules);
  // Season-long roster caps (max singles/total/partner days) exist to rotate players
  // fairly across the round robin -- they don't apply once playoffs start, so a
  // captain isn't blocked from fielding their best lineup by RR usage. The
  // structural rules below (no double-booking a player, doubles pairs must play
  // both their courts) still apply regardless.
  const enforceCapacityLimits = slots !== PLAYOFF_LINEUP_ROLE_SLOTS;
  const existing = enforceCapacityLimits ? buildExistingEligibility(matches, teams) : null;
  const lines = eligibilityLinesFromSlots(names, slots);
  const currentPlayers = new Map();
  const currentPairs = new Map();
  lines.forEach(line => {
    line.players.forEach(name => {
      const key = eligibilityPlayerKey(team.id, name);
      const row = currentPlayers.get(key) || { name, teamId: team.id, singles: false, doublesCount: 0 };
      if (line.type === 'singles') row.singles = true;
      if (line.type === 'doubles') row.doublesCount += 1;
      currentPlayers.set(key, row);
    });
    if (line.type === 'doubles' && line.players.length === 2) {
      const pk = eligibilityPairKey(team.id, line.players);
      const pair = currentPairs.get(pk) || { names: line.players, days: 0 };
      pair.days = 1;
      currentPairs.set(pk, pair);
    }
  });
  const errors = [];
  currentPlayers.forEach(row => {
    if (row.singles && row.doublesCount > 0) errors.push(`${row.name}: cannot play singles and doubles on the same match day`);
    if (row.doublesCount > 0 && row.doublesCount !== 2) errors.push(`${row.name}: doubles players must play both Doubles and Reverse Doubles`);
    if (!enforceCapacityLimits) return;
    const previous = existing.playerDays.get(eligibilityPlayerKey(row.teamId, row.name)) || { singlesDays: 0, doublesDays: 0 };
    const nextSingles = previous.singlesDays + (row.singles ? 1 : 0);
    const nextDoubles = previous.doublesDays + (row.doublesCount > 0 ? 1 : 0);
    const nextTotal = nextSingles + nextDoubles;
    if (nextSingles > rules.maxSinglesDays) errors.push(`${row.name}: singles limit exceeded (${nextSingles}/${rules.maxSinglesDays} Singles Days)`);
    if (nextTotal > rules.maxTotalMatchDays) errors.push(`${row.name}: match-day limit exceeded (${nextTotal}/${rules.maxTotalMatchDays} Match Days)`);
  });
  if (enforceCapacityLimits) {
    currentPairs.forEach((pair, pk) => {
      const nextPartnerDays = (existing.partnerDays.get(pk) || 0) + pair.days;
      if (nextPartnerDays > rules.maxPartnerDays) errors.push(`${pair.names.join(' + ')}: doubles partner limit exceeded (${nextPartnerDays}/${rules.maxPartnerDays} Match Days)`);
    });
  }
  return errors;
}

export function validateDashboardLineup(team, selected, matches, teams, eligibilityRules = DEFAULT_ELIGIBILITY_RULES, slots = LINEUP_ROLE_SLOTS) {
  const errors = [];
  const normalized = slots.map((_, idx) => selected[idx] || '');
  if (normalized.some(value => !value)) errors.push(`Select all ${slots.length} lineup slots before locking.`);
  const picked = normalized.filter(Boolean);
  if (new Set(picked).size !== picked.length) errors.push('A player can only appear in one lineup role.');
  picked.forEach(value => {
    if (!team?.players?.[Number(value)]?.name) errors.push('Every selected player must exist on your roster.');
  });
  errors.push(...captainLineupEligibilityErrors(team, selectedNames(team, normalized, slots), matches, teams, eligibilityRules, slots));
  return Array.from(new Set(errors));
}

export function lineupByLabel(submission) {
  return Object.fromEntries((submission?.lineup || []).map(line => [line.label, line.players || []]));
}

export function shareTeamName(team, fallback) {
  return String(team?.name || fallback || '').replace(/[^A-Za-z0-9&.'\- ]+/g, '').replace(/\s+/g, ' ').trim() || fallback || 'Team';
}

export function formatPlayers(players) {
  return (players || []).filter(Boolean).join(' / ') || 'Not available yet';
}

export function revealedLineupRows(mySubmission, opponentSubmission, fixture) {
  const mine = lineupByLabel(mySubmission);
  const theirs = lineupByLabel(opponentSubmission);
  return lineupLabelsFor(fixture).map(label => ({
    label,
    mine: mine[label] || [],
    theirs: theirs[label] || []
  }));
}

export function revealedRecordRows(revealedLineup, myTeamId, opponentTeamId, mySubmission, opponentSubmission, fixture) {
  const fallbackMine = lineupByLabel(mySubmission);
  const fallbackTheirs = lineupByLabel(opponentSubmission);
  if (!revealedLineup?.lineups) return revealedLineupRows(mySubmission, opponentSubmission, fixture);
  const mine = lineupByLabel({ lineup: revealedLineup.lineups?.[myTeamId] || [] });
  const theirs = lineupByLabel({ lineup: revealedLineup.lineups?.[opponentTeamId] || [] });
  return lineupLabelsFor(fixture).map(label => ({
    label,
    mine: mine[label]?.length ? mine[label] : (fallbackMine[label] || []),
    theirs: theirs[label]?.length ? theirs[label] : (fallbackTheirs[label] || [])
  }));
}

export function whatsappMessage(fixture, team, opponent, captainName, mySubmission, opponentSubmission, revealedLineup) {
  const leftTeam = fixture?.team1Id === opponent?.id ? opponent : team;
  const rightTeam = fixture?.team2Id === team?.id ? team : opponent;
  const leftSubmission = leftTeam?.id === team?.id ? mySubmission : opponentSubmission;
  const rightSubmission = rightTeam?.id === team?.id ? mySubmission : opponentSubmission;
  const leftTeamName = shareTeamName(leftTeam, 'Team 1');
  const rightTeamName = shareTeamName(rightTeam, 'Team 2');
  const rows = revealedRecordRows(revealedLineup, leftTeam?.id, rightTeam?.id, leftSubmission, rightSubmission, fixture)
    .map(row => `${row.label}: ${formatPlayers(row.mine)} vs ${formatPlayers(row.theirs)}`)
    .join('\n');
  const revealedAt = revealedLineup?.revealedAt || mySubmission?.revealedAt || opponentSubmission?.revealedAt || (mySubmission?.lockedAt && opponentSubmission?.lockedAt ? Math.max(mySubmission.lockedAt, opponentSubmission.lockedAt) : null);
  const group = fixture?.group || leftTeam?.group || rightTeam?.group || '—';
  const highlightedRows = rows.split('\n').map(row => row.replace(/^([^:]+):/, '*$1:*')).join('\n');
  return `🏆 *KOC Match Lineups*\n*Group ${group} · Round ${fixture?.round || '—'}*\n📅 ${formatDate(fixture?.date)} · ${fixture?.time || 'TBD'}\n📍 ${fixture?.location || 'Location TBD'}\n\n🔥 *${leftTeamName} vs ${rightTeamName}*\n\n👤 *Captain sharing:*\n${captainName || 'Captain'}\n\n✅ *Official lines revealed*\n${highlightedRows}\n\n⏱️ *Submission timeline*\n• *${leftTeamName} submitted:* ${dateTimeLabel(leftSubmission?.submittedAt || leftSubmission?.lockedAt)}\n• *${rightTeamName} submitted:* ${dateTimeLabel(rightSubmission?.submittedAt || rightSubmission?.lockedAt)}\n• *Final reveal:* ${dateTimeLabel(revealedAt)}\n\n🔑 *Schedule ID:* ${fixture?.id || '—'}\n📌 _The KOC App is the official source of truth for these lineups._`;
}

export function scoreEntryHref(fixture, revealedLineup, lineupSubmission) {
  const params = new URLSearchParams();
  if (fixture?.id) params.set('scheduleId', fixture.id);
  const revealId = revealedLineup?.revealId || lineupSubmission?.revealId;
  if (revealId) params.set('revealId', revealId);
  return `/score?${params.toString()}`;
}

export function statusForFixture(isCompleted, mine, theirs) {
  if (isCompleted) return LINEUP_STATUS.completed;
  // A submission only counts while it is locked AND has not been returned to the
  // captain by an admin (unlockedAt). Reveal requires BOTH sides to be actively
  // locked — otherwise a returned lineup would still read as "revealed" and leak a
  // stale lineup to the opponent while its captain is mid-resubmit.
  const mineLocked = !!mine?.lockedAt && !mine?.unlockedAt;
  const theirsLocked = !!theirs?.lockedAt && !theirs?.unlockedAt;
  if ((mine?.revealedAt && !mine?.unlockedAt) || (mineLocked && theirsLocked)) return LINEUP_STATUS.revealed;
  if (mineLocked) return LINEUP_STATUS.submitted;
  if (theirsLocked && !mineLocked) return LINEUP_STATUS.yourTurn;
  if (theirsLocked) return LINEUP_STATUS.waiting;
  return LINEUP_STATUS.notSubmitted;
}

export const LINE_LABELS = { S1: 'Singles 1', D1: 'Doubles 1', D2: 'Doubles 2', S2: 'Singles 2', S3: 'Singles 3', RD1: 'Rev Doubles 1', RD2: 'Rev Doubles 2' };

export function formatCompletedSetScore(set, flip = false) {
  if (!set) return '';
  const left = flip ? set.team2 : set.team1;
  const right = flip ? set.team1 : set.team2;
  if (left == null || right == null) return '';
  let score = `${left}-${right}`;
  if (set.tieBreak) {
    const tbLeft = flip ? set.tieBreak.team2 : set.tieBreak.team1;
    const tbRight = flip ? set.tieBreak.team1 : set.tieBreak.team2;
    if (tbLeft != null && tbRight != null) score += ` (${tbLeft}-${tbRight})`;
  }
  if (set.matchTieBreak && typeof set.matchTieBreak === 'object') {
    const mtbLeft = flip ? set.matchTieBreak.team2 : set.matchTieBreak.team1;
    const mtbRight = flip ? set.matchTieBreak.team1 : set.matchTieBreak.team2;
    if (mtbLeft != null && mtbRight != null) score += ` MTB ${mtbLeft}-${mtbRight}`;
  }
  return score;
}
