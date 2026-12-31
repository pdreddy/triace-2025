import { useTournament, useMyTeams } from '../hooks/useTournament';
import { useState } from 'react';
import { groupTeamIndex, groupIds, groupRoster, leagueGroups } from '@traice/core/leagueGroups.js';
import { canEnterScore, ScoreEntry } from './ScoreEntry';
import { Message } from './UI';
import { Link } from 'react-router-dom';
import { LeagueGroups, GroupPlayerNames } from './LeagueGroups';
import { standings } from '@traice/core/league.js';
import { teamName, StandingsTable, shortDate, FixtureCard } from './League';
import { GroupSetup } from '../features/league/GroupSetup.jsx';

export function GroupTournament({ view, group, onGroupChange }) {
  const { data, service, user } = useTournament();
  const myTeams = useMyTeams();
  const [feedback, setFeedback] = useState(null);
  const admin = !!user?.admin;
  const teams = groupTeamIndex(data);
  const mine = (id) => {
    const registration = teams.get(id)?.registrationId;
    return !!user?.captain && !!registration && Object.hasOwn(myTeams, registration);
  };
  const mySlots = new Set([...teams.keys()].filter(mine));
  const groupId = groupIds.includes(group)
    ? group
    : groupIds.find((id) => groupRoster(id).some((team) => mySlots.has(team.teamId))) || groupIds[0];
  const groupName = leagueGroups[groupIds.indexOf(groupId)].name;
  const canCorrect = (fixture) => admin && ['submitted', 'final'].includes(fixture.status);
  const ownsFixture = (fixture) => mine(fixture.home) || mine(fixture.away);
  const fixtures = Object.fromEntries(
    groupIds.map((id) => [
      id,
      Object.values(data.fixtures?.[id] || {}).sort((a, b) => a.round - b.round || a.id.localeCompare(b.id)),
    ]),
  );
  async function act(operation, message) {
    try {
      await operation();
      setFeedback({ message, view, groupId });
      return true;
    } catch (error) {
      setFeedback({ message: error.message, error: true, view, groupId });
    }
  }
  async function submit(fixture, entry) {
    await service.submitResult({ ...entry, tierId: fixture.tierId, fixtureId: fixture.id });
    setFeedback({
      view,
      groupId,
      message: admin ? 'Result saved. Standings updated.' : 'Score submitted for approval.',
    });
  }
  const matchesForGroup = fixtures[groupId];
  const scoreable = matchesForGroup.filter((fixture) =>
    canEnterScore(fixture, canCorrect(fixture), ownsFixture(fixture)),
  );
  const awaitingReview = admin ? matchesForGroup.filter((fixture) => fixture.status === 'submitted') : [];
  const review = (fixture, approve) =>
    act(
      () => service.reviewResult({ tierId: groupId, fixtureId: fixture.id, approve }),
      approve ? 'Result approved.' : 'Score returned for correction.',
    );
  return (
    <>
      {view === 'schedule' && <h2 className="round-title">{groupName} schedule</h2>}
      {view === 'score' && (
        <div className="league-section-bar">
          <h2>Score entry</h2>
          <label className="league-competition">
            Group
            <select
              value={groupId}
              onChange={(event) => {
                setFeedback(null);
                onGroupChange(event.target.value);
              }}
            >
              {groupIds.map((id, index) => (
                <option key={id} value={id}>
                  {leagueGroups[index].name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {feedback?.view === view && feedback.groupId === groupId && (
        <Message error={feedback.error}>{feedback.message}</Message>
      )}
      {view === 'teams' && (
        <>
          {admin && [...teams.values()].some((team) => !team.registrationId) && (
            <p className="small">
              To fill missing names, open Schedule A or Schedule B and link a registration or enter the player
              names.
            </p>
          )}
          {admin && data.settings?.aceNameMaskingEnabled && (
            <p className="small">
              Ace names are hidden by the masking setting in <Link to="/admin">Admin</Link>.
            </p>
          )}
          <LeagueGroups teams={teams} />
        </>
      )}
      {view === 'standings' && (
        <div className="group-standings">
          {groupIds.map((id, index) => {
            const rows = standings(
              groupRoster(id).map((team) => teams.get(team.teamId)),
              data.fixtures?.[id],
              data.leagueRules,
            );
            const completed = fixtures[id].filter((fixture) => fixture.status === 'final').length;
            return (
              <section className="round" key={id}>
                <h2 className="round-title">{leagueGroups[index].name} standings</h2>
                {fixtures[id].length > 0 && (
                  <p className="small">
                    {completed === fixtures[id].length
                      ? `Group winner: ${teamName(rows[0].team)}`
                      : `${completed} of ${fixtures[id].length} results final`}
                  </p>
                )}
                <StandingsTable group rows={rows} highlight={mySlots} rules={data.leagueRules} />
              </section>
            );
          })}
        </div>
      )}
      {view === 'schedule' && (
        <section className="schedule-view" aria-label={`${groupName} schedule`}>
          {admin && (
            <GroupSetup
              key={groupId}
              groupId={groupId}
              schedule={data.schedules?.[groupId]}
              onSave={(entry) => act(() => service.generateFixtures(entry), 'Group schedule saved.')}
            />
          )}
          {!matchesForGroup.length && (
            <p className="small">The group schedule appears after an admin sets the start date.</p>
          )}
          {[...new Set(matchesForGroup.map((fixture) => fixture.round))].map((round) => {
            const matches = matchesForGroup.filter((fixture) => fixture.round === round);
            const playing = new Set(matches.flatMap((fixture) => [fixture.home, fixture.away]));
            const byes = groupRoster(groupId).filter((team) => !playing.has(team.teamId));
            return (
              <section key={round} className="round schedule-round">
                <h2 className="round-title">
                  Round {round} · {shortDate(matches[0].startsOn)} – {shortDate(matches[0].dueBy)}
                </h2>
                <div className="fixture-list">
                  {matches.map((fixture) => (
                    <FixtureCard
                      compact
                      key={`${groupId}:${fixture.id}`}
                      fixture={fixture}
                      teams={teams}
                      mine={ownsFixture(fixture)}
                      admin={admin}
                      onSubmit={
                        canCorrect(fixture) || ownsFixture(fixture) ? (entry) => submit(fixture, entry) : undefined
                      }
                      onReview={admin ? (approve) => review(fixture, approve) : undefined}
                      onMove={(dueBy) =>
                        act(
                          () => service.moveFixture({ tierId: groupId, fixtureId: fixture.id, dueBy }),
                          'Deadline saved.',
                        )
                      }
                    />
                  ))}
                </div>
                {byes.map((team) => (
                  <p key={team.teamId} className="group-schedule-bye">
                    Bye · <GroupPlayerNames team={teams.get(team.teamId)} />
                  </p>
                ))}
              </section>
            );
          })}
        </section>
      )}
      {view === 'score' && (
        <>
          {!admin && !user?.captain && (
            <p className="small">
              <Link to="/captain">Captain sign in</Link> to submit a score for your team.
            </p>
          )}
          {user?.captain && !mySlots.size && (
            <p className="small">Ask the admin to link your registration to your group team.</p>
          )}
          {awaitingReview.length > 0 && (
            <section className="round">
              <h3 className="round-title">Awaiting approval · {awaitingReview.length}</h3>
              <div className="fixture-list">
                {awaitingReview.map((fixture) => (
                  <FixtureCard
                    key={`${groupId}:${fixture.id}`}
                    fixture={fixture}
                    teams={teams}
                    onReview={(approve) => review(fixture, approve)}
                  />
                ))}
              </div>
            </section>
          )}
          {scoreable.length > 0 && admin && <h3 className="round-title">Correct a score</h3>}
          <ScoreEntry
            key={groupId}
            fixtures={scoreable}
            teams={teams}
            admin={admin}
            onSubmit={submit}
            emptyMessage={`No ${groupName} fixtures are available for ${admin ? 'correction' : 'score entry'}.`}
          />
        </>
      )}
    </>
  );
}
