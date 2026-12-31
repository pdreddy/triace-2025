import { challengeStatus } from '@traice/core/league.js';
import { useState } from 'react';
import { teamName } from '../../components/League';
import { Message } from '../../components/UI';

function ChallengePanel({ data, tierId, teamId, teams, service, onDone }) {
  const status = challengeStatus(data, tierId, teamId),
    rules = data.leagueRules;
  const [target, setTarget] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  if (!rules?.challengeEnabled || status.position < rules.challengerFrom || status.position > rules.challengerTo)
    return null;
  async function issue() {
    setBusy(true);
    setError('');
    try {
      await service.issueChallenge({ tierId, challenger: teamId, target });
      onDone(`Challenge issued to ${teamName(teams.get(target))}. It’s in your fixtures.`);
      setTarget('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card challenge-panel">
      <div className="card-head">
        <h3>Challenge rule</h3>
        <span className="pill warn">Provisional</span>
      </div>
      <p className="small">
        {teamName(teams.get(teamId))} is #{status.position}. Teams in places {rules.challengerFrom}–
        {rules.challengerTo} can challenge one team in places {rules.targetFrom}–{rules.targetTo} once. Win and you
        swap places; lose and both stay.
      </p>
      {status.allowed ? (
        <div className="inline-form">
          <div className="field">
            <label htmlFor="challenge-target">Team to challenge</label>
            <select id="challenge-target" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="" disabled>
                Choose a team…
              </option>
              {status.targets.map((id) => (
                <option key={id} value={id}>
                  {teamName(teams.get(id))}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="button small" disabled={busy || !target} onClick={issue}>
            Issue challenge
          </button>
        </div>
      ) : (
        <ul className="reasons">
          {status.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <Message error>{error}</Message>
    </section>
  );
}

export { ChallengePanel };
