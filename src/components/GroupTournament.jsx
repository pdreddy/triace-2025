import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { groupIds, groupRoster, groupTeamIndex, leagueGroups } from '../../functions/lib/leagueGroups.js';
import { standings } from '../../functions/lib/league.js';
import { useRegistrations, useTournament, useMyTeams } from '../hooks/useTournament';
import { FixtureCard, shortDate, StandingsTable, teamName } from './League';
import { GroupPlayerNames, LeagueGroups } from './LeagueGroups';
import { canEnterScore, ScoreEntry } from './ScoreEntry';
import { Message } from './UI';

function GroupSetup({ groupId, schedule, onSave }) {
  const { teams, error, loading } = useRegistrations();
  const { service } = useTournament();
  const [savedNames, setSavedNames] = useState({});
  const [rosterEdits, setRosterEdits] = useState({});
  const [rosterPermission, setRosterPermission] = useState(false);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  useEffect(() => {
    let active = true;
    setRosterLoading(true);
    setRosterError('');
    service.getGroupRosterDrafts().then(drafts => {
      if (active) setSavedNames(drafts[groupId] || {});
    }).catch(error => {
      if (active) setRosterError(error.message);
    }).finally(() => {
      if (active) setRosterLoading(false);
    });
    return () => { active = false; };
  }, [groupId, service]);
  const [start, setStart] = useState(schedule?.start || '');
  const [interval, setInterval] = useState(schedule?.intervalDays || 7);
  const [links, setLinks] = useState(schedule?.registrations || {});
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const edits = Object.fromEntries(Object.entries(rosterEdits).filter(([slot]) => !links[slot]).map(([slot, names]) =>
        [slot, names.ace1Name?.trim() || names.ace2Name?.trim() ? { ace1Name: names.ace1Name?.trim(), ace2Name: names.ace2Name?.trim() } : null]
      ));
      const saved = await onSave({
        tierId: groupId, start, intervalDays: interval,
        registrations: Object.fromEntries(Object.entries(links).filter(([, id]) => id)),
        rosterEdits: edits,
        rosterPermission
      });
      if (saved) {
        setSavedNames(previous => ({ ...previous, ...edits }));
        setRosterEdits({});
        setRosterPermission(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="card">
      <summary>{schedule ? 'Edit dates and captain access' : 'Set up group schedule'}</summary>
      <form className="score-form" onSubmit={save}>
        <div className="group-setup-fields">
          <label>First round starts <input type="date" required value={start} onChange={event => setStart(event.target.value)} /></label>
          <label>Days per round <input type="number" required min="1" max="60" value={interval} onChange={event => setInterval(event.target.value)} /></label>
        </div>
        <Message error>{error}</Message>
        <details>
          <summary>Captain access · {Object.values(links).filter(Boolean).length} of {groupRoster(groupId).length} linked</summary>
          <p className="small">Link each registration so its captain can submit scores. Admins approve and correct scores.</p>
          <div className="group-setup-fields">
            {groupRoster(groupId).map(team => (
              <label key={team.teamId}>
                {team.name}
                <select value={links[team.teamId] || ''} disabled={loading || !!error || busy} onChange={event => setLinks({ ...links, [team.teamId]: event.target.value })}>
                  <option value="">Captain registration not linked</option>
                  {Object.values(teams).map(record => (
                    <option key={record.teamId} value={record.teamId}>
                      {[record.captain.firstName, record.captain.lastName, record.ace1.fullName, record.ace2.fullName].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>
        <details>
          <summary>Player names for unlinked teams</summary>
          <p className="small">Enter both Ace names for a team without a registration. The names appear publicly when Ace-name masking is off.</p>
          <Message error>{rosterError}</Message>
          <div className="group-setup-fields">
            {groupRoster(groupId).filter(team => !links[team.teamId]).map(team => {
              const names = rosterEdits[team.teamId] || savedNames[team.teamId] || {};
              return <fieldset key={team.teamId} disabled={busy || rosterLoading || !!rosterError}>
                <legend>{team.name}</legend>
                {['ace1Name', 'ace2Name'].map((key, j) => <label key={key}>Ace {j + 1} name
                  <input value={names[key] || ''} maxLength={80} onChange={event => setRosterEdits({
                    ...rosterEdits, [team.teamId]: { ...names, [key]: event.target.value }
                  })} />
                </label>)}
              </fieldset>;
            })}
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={rosterPermission} onChange={event => setRosterPermission(event.target.checked)} />
            <span>I have permission to publish the player names entered here.</span>
          </label>
        </details>
        <button className="button small" disabled={busy || loading || !!error}>{schedule ? 'Save group settings' : 'Generate group fixtures'}</button>
      </form>
    </details>
  );
}

export function GroupTournament({ view, group, onGroupChange }) {
  const { data, service, user } = useTournament();
  const myTeams = useMyTeams();
  const [feedback, setFeedback] = useState(null);
  const admin = !!user?.admin;
  const teams = groupTeamIndex(data);
  const mine = id => {
    const registration = teams.get(id)?.registrationId;
    return !!user?.captain && !!registration && Object.hasOwn(myTeams, registration);
  };
  const mySlots = new Set([...teams.keys()].filter(mine));
  const groupId = groupIds.includes(group) ? group : groupIds.find(id =>
    groupRoster(id).some(team => mySlots.has(team.teamId))
  ) || groupIds[0];
  const groupName = leagueGroups[groupIds.indexOf(groupId)].name;
  const canCorrect = fixture => admin && ['submitted', 'final'].includes(fixture.status);
  const ownsFixture = fixture => mine(fixture.home) || mine(fixture.away);
  const fixtures = Object.fromEntries(groupIds.map(id => [id,
    Object.values(data.fixtures?.[id] || {}).sort((a, b) => a.round - b.round || a.id.localeCompare(b.id))
  ]));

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
    setFeedback({ view, groupId, message: admin ? 'Result saved. Standings updated.' : 'Score submitted for approval.' });
  }

  const matchesForGroup = fixtures[groupId];
  const scoreable = matchesForGroup.filter(fixture => canEnterScore(fixture, canCorrect(fixture), ownsFixture(fixture)));
  const awaitingReview = admin ? matchesForGroup.filter(fixture => fixture.status === 'submitted') : [];
  const review = (fixture, approve) => act(
    () => service.reviewResult({ tierId: groupId, fixtureId: fixture.id, approve }),
    approve ? 'Result approved.' : 'Score returned for correction.'
  );

  return (
    <>
      {view === 'schedule' && <h2 className="round-title">{groupName} schedule</h2>}
      {view === 'score' && (
        <div className="league-section-bar">
          <h2>Score entry</h2>
          <label className="league-competition">Group
            <select value={groupId} onChange={event => { setFeedback(null); onGroupChange(event.target.value); }}>
              {groupIds.map((id, index) => <option key={id} value={id}>{leagueGroups[index].name}</option>)}
            </select>
          </label>
        </div>
      )}
      {feedback?.view === view && feedback.groupId === groupId && <Message error={feedback.error}>{feedback.message}</Message>}
      {view === 'teams' && <>
        {admin && [...teams.values()].some(team => !team.registrationId) && <p className="small">
          To fill missing names, open Schedule A or Schedule B and link a registration or enter the player names.
        </p>}
        {admin && data.settings?.aceNameMaskingEnabled && <p className="small">
          Ace names are hidden by the masking setting in <Link to="/admin">Admin</Link>.
        </p>}
        <LeagueGroups teams={teams} />
      </>}
      {view === 'standings' && (
        <div className="group-standings">
          {groupIds.map((id, index) => {
            const rows = standings(groupRoster(id).map(team => teams.get(team.teamId)), data.fixtures?.[id], data.leagueRules);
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
      {view === 'schedule' && (
        <section className="schedule-view" aria-label={`${groupName} schedule`}>
          {admin && <GroupSetup key={groupId} groupId={groupId} schedule={data.schedules?.[groupId]} onSave={entry => act(
            () => service.generateFixtures(entry), 'Group schedule saved.'
          )} />}
          {!matchesForGroup.length && <p className="small">The group schedule appears after an admin sets the start date.</p>}
          {[...new Set(matchesForGroup.map(fixture => fixture.round))].map(round => {
            const matches = matchesForGroup.filter(fixture => fixture.round === round);
            const playing = new Set(matches.flatMap(fixture => [fixture.home, fixture.away]));
            const byes = groupRoster(groupId).filter(team => !playing.has(team.teamId));
            return (
              <section key={round} className="round schedule-round">
                <h2 className="round-title">Round {round} · {shortDate(matches[0].startsOn)} – {shortDate(matches[0].dueBy)}</h2>
                <div className="fixture-list">
                  {matches.map(fixture => (
                    <FixtureCard compact key={`${groupId}:${fixture.id}`} fixture={fixture} teams={teams} mine={ownsFixture(fixture)} admin={admin}
                      onSubmit={canCorrect(fixture) || ownsFixture(fixture) ? entry => submit(fixture, entry) : undefined}
                      onReview={admin ? approve => review(fixture, approve) : undefined}
                      onMove={dueBy => act(() => service.moveFixture({ tierId: groupId, fixtureId: fixture.id, dueBy }), 'Deadline saved.')} />
                  ))}
                </div>
                {byes.map(team => <p key={team.teamId} className="group-schedule-bye">Bye · <GroupPlayerNames team={teams.get(team.teamId)} /></p>)}
              </section>
            );
          })}
        </section>
      )}
      {view === 'score' && (
        <>
          {!admin && !user?.captain && <p className="small"><Link to="/captain">Captain sign in</Link> to submit a score for your team.</p>}
          {user?.captain && !mySlots.size && <p className="small">Ask the admin to link your registration to your group team.</p>}
          {awaitingReview.length > 0 && <section className="round">
            <h3 className="round-title">Awaiting approval · {awaitingReview.length}</h3>
            <div className="fixture-list">
              {awaitingReview.map(fixture => <FixtureCard key={`${groupId}:${fixture.id}`} fixture={fixture} teams={teams}
                onReview={approve => review(fixture, approve)} />)}
            </div>
          </section>}
          {scoreable.length > 0 && admin && <h3 className="round-title">Correct a score</h3>}
          <ScoreEntry key={groupId} fixtures={scoreable} teams={teams} admin={admin} onSubmit={submit}
            emptyMessage={`No ${groupName} fixtures are available for ${admin ? 'correction' : 'score entry'}.`} />
        </>
      )}
    </>
  );
}
