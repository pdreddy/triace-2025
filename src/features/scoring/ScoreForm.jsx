import { FORMATS, deriveLineup } from '@traice/core/league.js';
import { useState } from 'react';
import { fromCourt, toCourt } from './model.js';
import { teamName, playerName } from '../../components/leagueTeams';
import { validateCourt, validateMatchScore, matchResult, SCORE_ERRORS } from '@traice/core/scoring.js';
import { LineupPicker } from './LineupPicker.jsx';
import { CourtEntry } from './CourtEntry.jsx';
import { Message } from '../../components/UI';

export function ScoreForm({ fixture, teams, admin, onSubmit }) {
  const format = FORMATS[fixture.format || 'rr'];
  const start = fixture.submission || fixture.result;
  const [courts, setCourts] = useState(() =>
    Object.fromEntries(format.map(({ key, type }) => [key, fromCourt(type, start?.courts?.[key])])),
  );
  const [lineups, setLineups] = useState(() => ({
    home: start?.lineups?.home || {},
    away: start?.lineups?.away || {},
  }));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const home = teams.get(fixture.home),
    away = teams.get(fixture.away);
  const homeName = teamName(home),
    awayName = teamName(away);
  const entered = Object.fromEntries(format.map(({ key, type }) => [key, toCourt(type, courts[key])]));
  const checks = Object.fromEntries(format.map(({ key }) => [key, validateCourt(entered[key])]));
  const lineupsDone = ['home', 'away'].every((side) => lineups[side].d1 && lineups[side].d2Partner);
  const scored = validateMatchScore(fixture.format || 'rr', entered).valid;
  const total = scored ? matchResult(fixture.format || 'rr', entered) : null;
  const complete = lineupsDone && scored;

  async function submit(event) {
    event.preventDefault();
    if (busy || !complete) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({ courts: entered, lineups });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const sidePlayers = (side) =>
    lineups[side].d1 && lineups[side].d2Partner
      ? Object.fromEntries(format.map((m) => [m.key, m.players(deriveLineup(lineups[side]))]))
      : null;
  const names = (side, key) => {
    const p = sidePlayers(side);
    return p ? p[key].map((r) => playerName(side === 'home' ? home : away, r)).join(' + ') : null;
  };

  return (
    <form className="score-form" onSubmit={submit} aria-label={`Score for ${homeName} v ${awayName}`}>
      {!start?.lineups && (
        <p className="small">
          Choose both teams’ lineups for this fixture. Court assignments appear after you select the Doubles 1 pair
          and Doubles 2 partner.
        </p>
      )}
      <div className="lineups">
        {['home', 'away'].map((side) => (
          <LineupPicker
            key={side}
            team={side === 'home' ? home : away}
            format={format}
            value={lineups[side]}
            onChange={(value) => setLineups((old) => ({ ...old, [side]: value }))}
          />
        ))}
      </div>
      <p className="small">
        Enter each score with {homeName} first, then {awayName}.
      </p>
      {format.map((court) => {
        const shown = checks[court.key].errors.filter((e) => e !== SCORE_ERRORS.incomplete);
        return (
          <fieldset key={court.key} className="score-row" disabled={busy}>
            <legend>{court.label}</legend>
            <p className="small court-players">
              {names('home', court.key) || homeName} <span className="muted">v</span>{' '}
              {names('away', court.key) || awayName}
            </p>
            <CourtEntry
              court={court}
              value={courts[court.key]}
              onChange={(v) => setCourts((old) => ({ ...old, [court.key]: v }))}
              homeName={homeName}
              awayName={awayName}
            />
            {shown.map((message) => (
              <p key={message} className="small warn-text" role="alert">
                {message}
              </p>
            ))}
          </fieldset>
        );
      })}
      {total && (
        <p className="score-preview">
          Encounter: <strong>{teamName(total.winner === 'home' ? home : away)}</strong> win {total.score} on courts
          · games {total.gamesHome}–{total.gamesAway}
        </p>
      )}
      {!lineupsDone && <p className="small">Choose both lineups to submit.</p>}
      <Message error>{error}</Message>
      <button className="button small" disabled={busy || !complete}>
        {busy ? 'Saving…' : admin ? 'Save final result' : 'Submit score for approval'}
      </button>
    </form>
  );
}
