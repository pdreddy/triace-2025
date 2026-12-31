import React, { useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ROLES, hasRole } from '../utils/roles';
import { DEFAULT_ELIGIBILITY_RULES } from '../utils/eligibilityRules';
import { approvedMatches } from '../utils/matchStatus';
import { resolveMatchTeams } from '../utils/matchTeams';
import { buildCaptainCapacityRows } from '../components/CaptainCapacity';
import { pairKey } from './home/captainHelpers';
import PublicDirectory from './home/PublicDirectory';
import CaptainDashboard from './home/CaptainDashboard';

export default function Home({ teams, schedule, matches = [], eligibilityRules = DEFAULT_ELIGIBILITY_RULES, lineupSubmissions = {}, revealedLineups = {}, lastRefreshed = Date.now(), onRefresh = () => {} }) {
  const { session } = useAuth();
  const scheduleItems = useMemo(() => Object.values(schedule || {}).filter(item => item?.type !== 'buffer'), [schedule]);
  const sortedFixtures = useMemo(() => [...scheduleItems].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || ''))), [scheduleItems]);
  const captainTeam = hasRole(session, [ROLES.CAPTAIN]) ? teams?.[session.teamId] : null;
  const captainFixtures = useMemo(() => {
    if (!captainTeam) return [];
    return sortedFixtures.filter(item => item.team1Id === captainTeam.id || item.team2Id === captainTeam.id);
  }, [captainTeam, sortedFixtures]);
  // A match tagged with its own scheduleId belongs to that fixture and no other --
  // matching by team pair alone would let an old regular-season result complete a
  // brand-new fixture between the same two teams (e.g. a playoff pairing of two
  // teams that already played each other in the round robin). Pair matching is
  // kept only as a fallback for legacy matches saved without a scheduleId.
  const { completedScheduleIds, completedPairKeysLegacy } = useMemo(() => {
    const scheduleIds = new Set();
    const pairKeysLegacy = new Set();
    approvedMatches(matches).forEach(match => {
      const scheduleId = match.scheduleId || match.matchScheduleId;
      if (scheduleId) { scheduleIds.add(String(scheduleId)); return; }
      const { team1, team2 } = resolveMatchTeams(match, teams);
      if (team1?.id && team2?.id) pairKeysLegacy.add(pairKey(team1.id, team2.id));
    });
    return { completedScheduleIds: scheduleIds, completedPairKeysLegacy: pairKeysLegacy };
  }, [matches, teams]);
  const isFixtureComplete = item => completedScheduleIds.has(String(item.id)) || completedPairKeysLegacy.has(pairKey(item.team1Id, item.team2Id));
  const completedCaptainFixtures = useMemo(() => captainFixtures
    .filter(item => item.status === 'completed' || isFixtureComplete(item))
    .map(item => ({ ...item, homeStatus: 'Completed' })), [captainFixtures, completedScheduleIds, completedPairKeysLegacy]);
  const upcomingCaptainFixtures = useMemo(() => captainFixtures
    .filter(item => item.status !== 'completed' && !isFixtureComplete(item))
    .map(item => ({ ...item, homeStatus: 'Upcoming' })), [captainFixtures, completedScheduleIds, completedPairKeysLegacy]);
  const overdueFixtures = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return upcomingCaptainFixtures.filter(item => {
      if (!item.date) return false;
      const [y, m, d] = item.date.split('-').map(Number);
      const fixtureDate = new Date(y, m - 1, d);
      return fixtureDate < today;
    });
  }, [upcomingCaptainFixtures]);
  const capacityRows = useMemo(() => captainTeam ? buildCaptainCapacityRows(captainTeam, teams, matches, eligibilityRules, lineupSubmissions) : [], [captainTeam, teams, matches, eligibilityRules, lineupSubmissions]);

  useEffect(() => {
    if (!captainTeam) return undefined;
    const id = setInterval(onRefresh, 120000); // auto-refresh captain dashboard every 2 minutes
    return () => clearInterval(id);
  }, [captainTeam, onRefresh]);

  if (captainTeam) {
    return (
      <CaptainDashboard
        captainTeam={captainTeam}
        teams={teams}
        matches={matches}
        eligibilityRules={eligibilityRules}
        lineupSubmissions={lineupSubmissions}
        revealedLineups={revealedLineups}
        session={session}
        lastRefreshed={lastRefreshed}
        onRefresh={onRefresh}
        upcomingCaptainFixtures={upcomingCaptainFixtures}
        completedCaptainFixtures={completedCaptainFixtures}
        overdueFixtures={overdueFixtures}
        capacityRows={capacityRows}
      />
    );
  }

  return <PublicDirectory />;
}
