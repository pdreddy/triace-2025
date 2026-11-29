import { useState } from 'react';
import { groupIds, groupRoster, groupTeamIndex, leagueGroups } from '../../functions/lib/leagueGroups.js';
import { standings } from '../../functions/lib/league.js';
import { useRegistrations, useTournament, useMyTeams } from '../hooks/useTournament';
import { FixtureCard, shortDate, StandingsTable, teamName } from './League';
import { LeagueGroups } from './LeagueGroups';
import { canEnterScore, ScoreEntry } from './ScoreEntry';
import { Message } from './UI';

function GroupSetup({ groupId, schedule, onSave }) {
  const { teams, error, loading } = useRegistrations();
  const [start, setStart] = useState(schedule?.start || '');
  const [interval, setInterval] = useState(schedule?.intervalDays || 7);
  const [links, setLinks] = useState(schedule?.registrations || {});
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave({
        tierId: groupId, start, intervalDays: interval,
        registrations: Object.fromEntries(Object.entries(links).filter(([, id]) => id))
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="card">
      <summary>{schedule ? 'Edit dates and captain access' : 'Set up group schedule'}</summary>
      <form className="score-form" onSubmit={save}>
        <label>First round starts <input type="date" required value={start} onChange={event => setStart(event.target.value)} /></label>
        <label>Days per round <input type="number" required min="1" max="60" value={interval} onChange={event => setInterval(event.target.value)} /></label>
        <p className="small">Link each captain’s registration to let them submit scores. Admins can enter scores for any fixture.</p>
        <Message error>{error}</Message>
        {groupRoster(groupId).map(team => (
          <label className="field" key={team.teamId}>
            {team.name}
            <select value={links[team.teamId] || ''} disabled={loading || !!error || busy} onChange={event => setLinks({ ...links, [team.teamId]: event.target.value })}>
              <option value="">Admin scoring only</option>
              {Object.values(teams).map(record => (
                <option key={record.teamId} value={record.teamId}>
                  {[record.captain.firstName, record.captain.lastName, record.ace1.fullName, record.ace2.fullName].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button className="button small" disabled={busy || loading || !!error}>{schedule ? 'Save group settings' : 'Generate group fixtures'}</button>
      </form>
    </details>
  );
}

export function GroupTournament() {
  const { data, service, user } = useTournament();
  const myTeams = useMyTeams();
  const [view, setView] = useState('roster');
  const [scoreGroup, setScoreGroup] = useState(groupIds[0]);
  const [feedback, setFeedback] = useState(null);
  const admin = !!user?.admin;
  const teams = groupTeamIndex(data);
  const mine = id => {
    const registration = teams.get(id)?.registrationId;
    return !!registration && Object.hasOwn(myTeams, registration);
  };
  const mySlots = new Set([...teams.keys()].filter(mine));
  const ownsFixture = fixture => mine(fixture.home) || mine(fixture.away);
  const fixtures = Object.fromEntries(groupIds.map(id => [id,
    Object.values(data.fixtures?.[id] || {}).sort((a, b) => a.round - b.round || a.id.localeCompare(b.id))
  ]));

  async function act(operation, message) {
    try {
      await operation();
      setFeedback({ message });
    } catch (error) {
      setFeedback({ message: error.message, error: true });
    }
  }
  async function submit(fixture, entry) {
    await service.submitResult({ ...entry, tierId: fixture.tierId, fixtureId: fixture.id });
    setFeedback({ message: admin ? 'Result saved. Standings updated.' : 'Score submitted for approval.' });
  }

  const navigation = [['roster', 'Teams'], ['standings', 'Group standings'], ...groupIds.map((id, index) => [id, `Schedule ${leagueGroups[index].name}`]), ['scores', 'Group score entry']];

  return (
    <>
      <div className="segmented labelled group-tournament-tabs" role="tablist" aria-label="Group tournament">
        {navigation.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setView(id); setFeedback(null); }}>{label}</button>)}
      </div>
      {feedback && <Message error={feedback.error}>{feedback.message}</Message>}
      {view === 'roster' && <LeagueGroups />}
      {view === 'standings' && (
        <div className="group-standings">
          {groupIds.map((id, index) => {
            const rows = standings(groupRoster(id), data.fixtures?.[id], data.leagueRules);
            const completed = fixtures[id].filter(fixture => fixture.status === 'final').length;
            return (
              <section className="round" key={id}>
                <h2 className="round-title">{leagueGroups[index].name} standings</h2>
                {fixtures[id].length > 0 && <p className="small">{completed === fixtures[id].length
                  ? `Group winner: ${teamName(rows[0].team)}`
                  : `${completed} of ${fixtures[id].length} results final`}</p>}
                <StandingsTable group rows={rows} highlight={mySlots} rules={data.leagueRules} />
              </section>
            );
          })}
        </div>
      )}
      {groupIds.includes(view) && (
        <section className="schedule-view" aria-label="Group schedule">
          {admin && <GroupSetup key={view} groupId={view} schedule={data.schedules?.[view]} onSave={entry => act(
            () => service.generateFixtures(entry), 'Group schedule saved.'
          )} />}
          {!fixtures[view].length && <p className="small">The group schedule appears after an admin sets the start date.</p>}
          {[...new Set(fixtures[view].map(fixture => fixture.round))].map(round => {
            const matches = fixtures[view].filter(fixture => fixture.round === round);
            const playing = new Set(matches.flatMap(fixture => [fixture.home, fixture.away]));
            const byes = groupRoster(view).filter(team => !playing.has(team.teamId));
            return (
              <section key={round} className="round schedule-round">
                <h2 className="round-title">Round {round} · {shortDate(matches[0].startsOn)} – {shortDate(matches[0].dueBy)}</h2>
                <div className="fixture-list">
                  {matches.map(fixture => (
                    <FixtureCard key={fixture.id} fixture={fixture} teams={teams} mine={ownsFixture(fixture)} admin={admin}
                      onSubmit={entry => submit(fixture, entry)}
                      onReview={admin ? approve => act(() => service.reviewResult({ tierId: view, fixtureId: fixture.id, approve }), approve ? 'Result approved.' : 'Score returned for correction.') : undefined}
                      onMove={dueBy => act(() => service.moveFixture({ tierId: view, fixtureId: fixture.id, dueBy }), 'Deadline saved.')} />
                  ))}
                </div>
                {byes.map(team => <p key={team.teamId} className="pill warn">Bye · {teamName(team)}</p>)}
              </section>
            );
          })}
        </section>
      )}
      {view === 'scores' && (
        <>
          <label className="field">Scoring group
            <select value={scoreGroup} onChange={event => setScoreGroup(event.target.value)}>
              {groupIds.map((id, index) => <option key={id} value={id}>{leagueGroups[index].name}</option>)}
            </select>
          </label>
          <ScoreEntry key={scoreGroup} fixtures={fixtures[scoreGroup].filter(fixture => canEnterScore(fixture, admin, ownsFixture(fixture)))}
            teams={teams} admin={admin} onSubmit={submit} />
        </>
      )}
    </>
  );
}
