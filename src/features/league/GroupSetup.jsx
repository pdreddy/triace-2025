import { useRegistrations, useTournament } from '../../hooks/useTournament';
import { useState, useEffect } from 'react';
import { Message } from '../../components/UI';
import { groupRoster } from '@traice/core/leagueGroups.js';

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
    service
      .getGroupRosterDrafts()
      .then((drafts) => {
        if (active) setSavedNames(drafts[groupId] || {});
      })
      .catch((error) => {
        if (active) setRosterError(error.message);
      })
      .finally(() => {
        if (active) setRosterLoading(false);
      });
    return () => {
      active = false;
    };
  }, [groupId, service]);
  const [start, setStart] = useState(schedule?.start || '');
  const [interval, setInterval] = useState(schedule?.intervalDays || 7);
  const [links, setLinks] = useState(schedule?.registrations || {});
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const edits = Object.fromEntries(
        Object.entries(rosterEdits)
          .filter(([slot]) => !links[slot])
          .map(([slot, names]) => [
            slot,
            names.ace1Name?.trim() || names.ace2Name?.trim()
              ? { ace1Name: names.ace1Name?.trim(), ace2Name: names.ace2Name?.trim() }
              : null,
          ]),
      );
      const saved = await onSave({
        tierId: groupId,
        start,
        intervalDays: interval,
        registrations: Object.fromEntries(Object.entries(links).filter(([, id]) => id)),
        rosterEdits: edits,
        rosterPermission,
      });
      if (saved) {
        setSavedNames((previous) => ({ ...previous, ...edits }));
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
          <label>
            First round starts{' '}
            <input type="date" required value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>
            Days per round{' '}
            <input
              type="number"
              required
              min="1"
              max="60"
              value={interval}
              onChange={(event) => setInterval(event.target.value)}
            />
          </label>
        </div>
        <Message error>{error}</Message>
        <details>
          <summary>
            Captain access · {Object.values(links).filter(Boolean).length} of {groupRoster(groupId).length} linked
          </summary>
          <p className="small">
            Link each registration so its captain can submit scores. Admins approve and correct scores.
          </p>
          <div className="group-setup-fields">
            {groupRoster(groupId).map((team) => (
              <label key={team.teamId}>
                {team.name}
                <select
                  value={links[team.teamId] || ''}
                  disabled={loading || !!error || busy}
                  onChange={(event) => setLinks({ ...links, [team.teamId]: event.target.value })}
                >
                  <option value="">Captain registration not linked</option>
                  {Object.values(teams).map((record) => (
                    <option key={record.teamId} value={record.teamId}>
                      {[
                        record.captain.firstName,
                        record.captain.lastName,
                        record.ace1.fullName,
                        record.ace2.fullName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>
        <details>
          <summary>Player names for unlinked teams</summary>
          <p className="small">
            Enter both Ace names for a team without a registration. The names appear publicly when Ace-name masking
            is off.
          </p>
          <Message error>{rosterError}</Message>
          <div className="group-setup-fields">
            {groupRoster(groupId)
              .filter((team) => !links[team.teamId])
              .map((team) => {
                const names = rosterEdits[team.teamId] || savedNames[team.teamId] || {};
                return (
                  <fieldset key={team.teamId} disabled={busy || rosterLoading || !!rosterError}>
                    <legend>{team.name}</legend>
                    {['ace1Name', 'ace2Name'].map((key, j) => (
                      <label key={key}>
                        Ace {j + 1} name
                        <input
                          value={names[key] || ''}
                          maxLength={80}
                          onChange={(event) =>
                            setRosterEdits({
                              ...rosterEdits,
                              [team.teamId]: { ...names, [key]: event.target.value },
                            })
                          }
                        />
                      </label>
                    ))}
                  </fieldset>
                );
              })}
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={rosterPermission}
              onChange={(event) => setRosterPermission(event.target.checked)}
            />
            <span>I have permission to publish the player names entered here.</span>
          </label>
        </details>
        <button className="button small" disabled={busy || loading || !!error}>
          {schedule ? 'Save group settings' : 'Generate group fixtures'}
        </button>
      </form>
    </details>
  );
}

export { GroupSetup };
