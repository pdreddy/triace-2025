import { computeGroupStandings } from './standings';
import { matchWinnerId } from './matchTeams';
import { isApprovedMatch } from './matchStatus';
import { KOC3_SCHEDULE_VERSION } from './roundRobin';

export const PLAYOFF_GROUP = 'PLAYOFF';

// Fixed crossover seeding: each group's high seeds meet the other group's lowest.
export const QF_SLOTS = [
  { key: 'QF1', label: 'QF1', half: 'top', aSeed: 1, bSeed: 4 },
  { key: 'QF2', label: 'QF2', half: 'top', aSeed: 2, bSeed: 3 },
  { key: 'QF3', label: 'QF3', half: 'bottom', aSeed: 3, bSeed: 2 },
  { key: 'QF4', label: 'QF4', half: 'bottom', aSeed: 4, bSeed: 1 }
];

export const SF_SLOTS = [
  { key: 'SF1', label: 'SF1', from: ['QF1', 'QF3'] },
  { key: 'SF2', label: 'SF2', from: ['QF2', 'QF4'] }
];

export const FINAL_SLOT = { key: 'FINAL', label: 'Final', from: ['SF1', 'SF2'] };

function playoffFixtureId(key) {
  return `playoff-${key.toLowerCase()}`;
}

function fixtureForKey(schedule, key) {
  return schedule?.[playoffFixtureId(key)] || null;
}

// A playoff fixture's opponents are resolved once via team1Id/team2Id at creation
// time, so we just need the approved score to know who advanced.
function winnerOfFixture(fixture, matches, teams) {
  if (!fixture) return null;
  const approved = (matches || []).find(m => isApprovedMatch(m) && String(m.scheduleId || m.matchScheduleId || '') === String(fixture.id));
  if (!approved) return null;
  const winnerId = matchWinnerId(approved, teams);
  return winnerId || null;
}

function teamStub(id, teams) {
  if (!id) return null;
  const t = teams?.[id];
  return t ? { id, name: t.name, abbreviation: t.abbreviation, logoUrl: t.logoUrl || null } : { id, name: id, abbreviation: id };
}

/**
 * Builds the full playoff bracket view model: top-4 seeds for each group, the
 * quarterfinal/semifinal/final slots with resolved teams (once seeded or once a
 * prior round's winner is known), and each slot's live schedule fixture + status.
 */
export function resolveBracket({ teams = {}, matches = [], schedule = {} }) {
  const list = Object.values(teams || {});
  const groupA = list.filter(t => (t.group || 'A') === 'A');
  const groupB = list.filter(t => t.group === 'B');
  const standingsA = computeGroupStandings(groupA, matches, teams);
  const standingsB = computeGroupStandings(groupB, matches, teams);
  const top4A = standingsA.slice(0, 4);
  const top4B = standingsB.slice(0, 4);
  const seedTeam = (seedList, seed) => seedList[seed - 1] ? { id: seedList[seed - 1].id, name: seedList[seed - 1].team, abbreviation: seedList[seed - 1].abbr, logoUrl: seedList[seed - 1].logoUrl } : null;

  const qf = QF_SLOTS.map(slot => {
    const fixture = fixtureForKey(schedule, slot.key);
    const teamA = fixture ? teamStub(fixture.team1Id, teams) : seedTeam(top4A, slot.aSeed);
    const teamB = fixture ? teamStub(fixture.team2Id, teams) : seedTeam(top4B, slot.bSeed);
    const winnerId = winnerOfFixture(fixture, matches, teams);
    return { ...slot, teamA, teamB, aSeedLabel: `A${slot.aSeed}`, bSeedLabel: `B${slot.bSeed}`, fixture, winnerId, winner: winnerId ? teamStub(winnerId, teams) : null };
  });
  const qfByKey = Object.fromEntries(qf.map(q => [q.key, q]));

  const sf = SF_SLOTS.map(slot => {
    const fixture = fixtureForKey(schedule, slot.key);
    const [fromA, fromB] = slot.from.map(k => qfByKey[k]);
    const teamA = fixture ? teamStub(fixture.team1Id, teams) : (fromA?.winner || null);
    const teamB = fixture ? teamStub(fixture.team2Id, teams) : (fromB?.winner || null);
    const winnerId = winnerOfFixture(fixture, matches, teams);
    return { ...slot, teamA, teamB, fromLabels: slot.from.map(k => qfByKey[k]?.label || k), fixture, winnerId, winner: winnerId ? teamStub(winnerId, teams) : null };
  });
  const sfByKey = Object.fromEntries(sf.map(s => [s.key, s]));

  const finalFixture = fixtureForKey(schedule, FINAL_SLOT.key);
  const [sfA, sfB] = FINAL_SLOT.from.map(k => sfByKey[k]);
  const finalTeamA = finalFixture ? teamStub(finalFixture.team1Id, teams) : (sfA?.winner || null);
  const finalTeamB = finalFixture ? teamStub(finalFixture.team2Id, teams) : (sfB?.winner || null);
  const finalWinnerId = winnerOfFixture(finalFixture, matches, teams);
  const final = {
    ...FINAL_SLOT,
    teamA: finalTeamA, teamB: finalTeamB,
    fromLabels: FINAL_SLOT.from.map(k => sfByKey[k]?.label || k),
    fixture: finalFixture, winnerId: finalWinnerId,
    winner: finalWinnerId ? teamStub(finalWinnerId, teams) : null
  };

  return {
    top4A, top4B,
    groupAComplete: standingsA.length >= 4,
    groupBComplete: standingsB.length >= 4,
    qf, sf, final,
    qfGenerated: qf.every(q => !!q.fixture),
    qfComplete: qf.every(q => !!q.winnerId),
    sfGenerated: sf.every(s => !!s.fixture),
    sfComplete: sf.every(s => !!s.winnerId),
    finalGenerated: !!final.fixture,
    finalComplete: !!final.winnerId
  };
}

function buildFixture({ id, teamA, teamB, stage, label, round, date }) {
  return {
    id,
    group: PLAYOFF_GROUP,
    // Aligns with the pre-existing "isPlayoff" exemption checks scattered through
    // ScoreEntry.js/CaptainDashboard.js (one-score-per-team-per-RR-match, etc.).
    matchType: 'playoff',
    stage,
    stageLabel: label,
    round,
    date: date || '',
    time: '',
    team1Id: teamA.id,
    team2Id: teamB.id,
    status: 'scheduled',
    // Without this, App.js's startup seeding effect sees a schedule entry that
    // doesn't carry the current round-robin scheduleVersion and concludes the
    // *entire* schedule is stale, wiping every playoff fixture back out on the
    // next full app reload (by anyone, not just the admin who generated them).
    scheduleVersion: KOC3_SCHEDULE_VERSION
  };
}

// Returns { updates } keyed by schedule path for admin to write via `update(ref(db, PATHS.schedule), updates)`,
// or { error } if the group stage isn't finished yet.
export function buildQuarterfinalUpdates(bracket) {
  if (!bracket.groupAComplete || !bracket.groupBComplete) {
    return { error: 'Both groups need at least 4 teams with standings before quarterfinals can be generated.' };
  }
  const missing = QF_SLOTS.filter((slot, i) => !bracket.top4A[slot.aSeed - 1] || !bracket.top4B[slot.bSeed - 1]);
  if (missing.length) return { error: 'Top-4 seeds are not fully determined yet for one or both groups.' };
  const updates = {};
  bracket.qf.forEach((q, i) => {
    if (q.fixture) return; // already generated
    const fixtureId = playoffFixtureId(q.key);
    updates[fixtureId] = buildFixture({ id: fixtureId, teamA: q.teamA, teamB: q.teamB, stage: 'QF', label: q.label, round: 100 + i });
  });
  return { updates };
}

export function buildSemifinalUpdates(bracket) {
  if (!bracket.qfComplete) return { error: 'All four quarterfinal matches need an approved score first.' };
  const updates = {};
  bracket.sf.forEach((s, i) => {
    if (s.fixture) return;
    if (!s.teamA || !s.teamB) return;
    const fixtureId = playoffFixtureId(s.key);
    updates[fixtureId] = buildFixture({ id: fixtureId, teamA: s.teamA, teamB: s.teamB, stage: 'SF', label: s.label, round: 110 + i });
  });
  if (Object.keys(updates).length === 0) return { error: 'Semifinal matchups could not be determined yet.' };
  return { updates };
}

export function buildFinalUpdates(bracket) {
  if (!bracket.sfComplete) return { error: 'Both semifinal matches need an approved score first.' };
  if (bracket.final.fixture) return { error: 'The final has already been generated.' };
  if (!bracket.final.teamA || !bracket.final.teamB) return { error: 'Final matchup could not be determined yet.' };
  const fixtureId = playoffFixtureId(FINAL_SLOT.key);
  return { updates: { [fixtureId]: buildFixture({ id: fixtureId, teamA: bracket.final.teamA, teamB: bracket.final.teamB, stage: 'F', label: 'Final', round: 120 }) } };
}

export function playoffFixtureIds() {
  return [...QF_SLOTS, ...SF_SLOTS, FINAL_SLOT].map(slot => playoffFixtureId(slot.key));
}

export function fixtureDisplayName(fixture, teams) {
  if (!fixture) return '';
  const t1 = teams?.[fixture.team1Id];
  const t2 = teams?.[fixture.team2Id];
  return `${t1?.name || 'TBD'} vs ${t2?.name || 'TBD'}`;
}
