import { useState } from 'react';
import { GroupPlayerNames } from './LeagueGroups';
import { Message } from './UI';
import { playerName, teamName } from './leagueTeams';
import { validateCourt, validateDoublesSet, validateMatchScore, matchResult, SCORE_ERRORS } from '../../functions/lib/scoring.js';
import { FORMATS, deriveLineup } from '../../functions/lib/league.js';

const PAIRS = [['captain', 'ace1'], ['captain', 'ace2'], ['ace1', 'ace2']];

export function canEnterScore(fixture, admin, mine) {
  return Boolean(fixture.home && fixture.away && (admin || (mine && fixture.status !== 'final')));
}

export function ScoreEntry({ fixtures, teams, admin, onSubmit, emptyMessage = 'No fixtures are available for score entry.' }) {
  const [selectedId, setSelectedId] = useState('');
  const selected = fixtures.find(fixture => fixture.id === selectedId);
  if (!fixtures.length) return <p className="small">{emptyMessage}</p>;

  return (
    <section className="card">
      <div className="field">
        <label htmlFor="score-fixture">Fixture to score</label>
        <select id="score-fixture" value={selected?.id || ''} onChange={event => setSelectedId(event.target.value)}>
          <option value="">Choose a fixture…</option>
          {fixtures.map(fixture => (
            <option key={fixture.id} value={fixture.id}>
              {fixture.label || `Round ${fixture.round}`} · {teamName(teams.get(fixture.home))} vs {teamName(teams.get(fixture.away))}{fixture.status === 'submitted' ? ' · Awaiting approval' : fixture.status === 'final' ? ' · Final' : ''}
            </option>
          ))}
        </select>
      </div>
      {selected && <ScoreForm key={selected.id} fixture={selected} teams={teams} admin={admin} onSubmit={async entry => {
        await onSubmit(selected, entry);
        setSelectedId('');
      }} />}
    </section>
  );
}

function LineupPicker({ team, value, onChange, format }) {
  const lineup = value.d1 ? deriveLineup(value) : null, label = teamName(team);
  return (
    <fieldset className="lineup">
      <legend>{label} lineup</legend>
      {team?.groupSlot && <p className="small"><GroupPlayerNames team={team} /></p>}
      <label>Doubles 1 pair
        <select aria-label={`${label} Doubles 1 pair`} value={value.d1 ? value.d1.join('+') : ''} onChange={e => onChange({ d1: e.target.value.split('+'), d2Partner: '' })}>
          <option value="" disabled>Choose…</option>
          {PAIRS.map(pair => <option key={pair.join('+')} value={pair.join('+')}>{pair.map(r => playerName(team, r)).join(' + ')}</option>)}
        </select>
      </label>
      <label>Doubles 2 partner for {lineup ? playerName(team, lineup.third) : 'the third player'}
        <select aria-label={`${label} Doubles 2 partner`} value={value.d2Partner || ''} disabled={!value.d1} onChange={e => onChange({ ...value, d2Partner: e.target.value })}>
          <option value="" disabled>Choose…</option>
          {(value.d1 || []).map(r => <option key={r} value={r}>{playerName(team, r)}</option>)}
        </select>
      </label>
      {lineup && value.d2Partner && (
        <p className="lineup-summary">{format.map(m => <span key={m.key}><b>{m.label}</b> {m.players(deriveLineup(value)).map(r => playerName(team, r)).join(' + ')}</span>)}</p>
      )}
    </fieldset>
  );
}

// ---------- Score entry ----------
// Each court is typed as numbers for the home and away side; scoring.js decides what is valid.
const blankSet = () => ({ a: '', b: '', ta: '', tb: '' });
const blankCourt = type => (type === 'singles' ? blankSet() : type === 'super' ? { a: '', b: '' } : { sets: [blankSet(), blankSet()], third: { format: '', ...blankSet() } });
const num = v => (v === '' || v == null ? null : Number(v));
const toSet = x => ({ home: num(x.a), away: num(x.b), ...(x.ta !== '' || x.tb !== '' ? { tiebreak: { home: num(x.ta), away: num(x.tb) } } : {}) });
const fromSet = x => (x ? { a: String(x.home), b: String(x.away), ta: x.tiebreak ? String(x.tiebreak.home) : '', tb: x.tiebreak ? String(x.tiebreak.away) : '' } : blankSet());
function fromCourt(type, c) {
  if (!c) return blankCourt(type);
  if (type === 'singles') return fromSet(c.set);
  if (type === 'super') return { a: String(c.home), b: String(c.away) };
  const third = c.third?.format === 'matchTiebreak' ? { format: 'matchTiebreak', ...blankSet(), a: String(c.third.home), b: String(c.third.away) } : c.third?.format === 'fullSet' ? { format: 'fullSet', ...fromSet(c.third.set) } : { format: '', ...blankSet() };
  return { sets: c.sets.map(fromSet), third };
}
const splitSets = sets => { const [x, y] = sets.map(set => validateDoublesSet(toSet(set)).winner); return !!x && !!y && x !== y; };
function toCourt(type, v) {
  if (type === 'singles') return { type, set: toSet(v) };
  if (type === 'super') return { type, home: num(v.a), away: num(v.b) };
  const split = splitSets(v.sets), t = v.third;
  const third = !split ? null : t.format === 'matchTiebreak' ? { format: 'matchTiebreak', home: num(t.a), away: num(t.b) } : t.format === 'fullSet' ? { format: 'fullSet', set: toSet(t) } : { format: '' };
  return { type, sets: v.sets.map(toSet), ...(third ? { third } : {}) };
}

function Points({ label, a, b, onA, onB, homeName, awayName, max = 99 }) {
  return (
    <span className="score-pair">
      <input type="number" inputMode="numeric" min="0" max={max} aria-label={`${label} ${homeName}`} value={a} onChange={e => onA(e.target.value)} />
      <span aria-hidden="true">–</span>
      <input type="number" inputMode="numeric" min="0" max={max} aria-label={`${label} ${awayName}`} value={b} onChange={e => onB(e.target.value)} />
    </span>
  );
}

// One set (or pro set): the games, plus tiebreak points when the score needs them.
function SetRow({ label, value, onChange, tbAt, games, homeName, awayName }) {
  const hi = Math.max(Number(value.a), Number(value.b)), lo = Math.min(Number(value.a), Number(value.b));
  const needsTiebreak = value.a !== '' && value.b !== '' && hi === games && lo === tbAt;
  const set = patch => onChange({ ...value, ...patch });
  return (
    <div className="set-row">
      <span className="set-label">{label}</span>
      <Points label={label} a={value.a} b={value.b} onA={a => set({ a })} onB={b => set({ b })} homeName={homeName} awayName={awayName} max={games} />
      {needsTiebreak && <span className="tiebreak-entry">tiebreak <Points label={`${label} tiebreak`} a={value.ta} b={value.tb} onA={ta => set({ ta })} onB={tb => set({ tb })} homeName={homeName} awayName={awayName} /></span>}
    </div>
  );
}

function CourtEntry({ court, value, onChange, homeName, awayName }) {
  const names = { homeName, awayName };
  if (court.type === 'singles') return <SetRow label="Pro set" value={value} onChange={onChange} tbAt={7} games={8} {...names} />;
  if (court.type === 'super') return <div className="set-row"><span className="set-label">10-point tiebreak</span><Points label="Tiebreak" a={value.a} b={value.b} onA={a => onChange({ ...value, a })} onB={b => onChange({ ...value, b })} {...names} /></div>;
  const setAt = (i, v) => onChange({ ...value, sets: value.sets.map((x, k) => (k === i ? v : x)) });
  const t = value.third, split = splitSets(value.sets);
  return (
    <>
      {value.sets.map((set, i) => <SetRow key={i} label={`Set ${i + 1}`} value={set} onChange={v => setAt(i, v)} tbAt={3} games={4} {...names} />)}
      {split && (
        <div className="set-row">
          <label className="set-label">Third set
            <select aria-label={`${court.label} third-set format`} value={t.format} onChange={e => onChange({ ...value, third: { ...t, format: e.target.value } })}>
              <option value="">Choose format…</option>
              <option value="matchTiebreak">10-point match tiebreak</option>
              <option value="fullSet">Full set</option>
            </select>
          </label>
          {t.format === 'matchTiebreak' && <Points label="Match tiebreak" a={t.a} b={t.b} onA={a => onChange({ ...value, third: { ...t, a } })} onB={b => onChange({ ...value, third: { ...t, b } })} {...names} />}
          {t.format === 'fullSet' && <SetRow label="Third set" value={t} onChange={v => onChange({ ...value, third: { format: 'fullSet', ...v } })} tbAt={3} games={4} {...names} />}
        </div>
      )}
    </>
  );
}

export function ScoreForm({ fixture, teams, admin, onSubmit }) {
  const format = FORMATS[fixture.format || 'rr'];
  const start = fixture.submission || fixture.result;
  const [courts, setCourts] = useState(() => Object.fromEntries(format.map(({ key, type }) => [key, fromCourt(type, start?.courts?.[key])])));
  const [lineups, setLineups] = useState(() => ({ home: start?.lineups?.home || {}, away: start?.lineups?.away || {} }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const home = teams.get(fixture.home), away = teams.get(fixture.away);
  const homeName = teamName(home), awayName = teamName(away);
  const entered = Object.fromEntries(format.map(({ key, type }) => [key, toCourt(type, courts[key])]));
  const checks = Object.fromEntries(format.map(({ key }) => [key, validateCourt(entered[key])]));
  const lineupsDone = ['home', 'away'].every(side => lineups[side].d1 && lineups[side].d2Partner);
  const scored = validateMatchScore(fixture.format || 'rr', entered).valid;
  const total = scored ? matchResult(fixture.format || 'rr', entered) : null;
  const complete = lineupsDone && scored;

  async function submit(event) {
    event.preventDefault();
    if (busy || !complete) return;
    setBusy(true); setError('');
    try { await onSubmit({ courts: entered, lineups }); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const sidePlayers = side => (lineups[side].d1 && lineups[side].d2Partner ? Object.fromEntries(format.map(m => [m.key, m.players(deriveLineup(lineups[side]))])) : null);
  const names = (side, key) => { const p = sidePlayers(side); return p ? p[key].map(r => playerName(side === 'home' ? home : away, r)).join(' + ') : null; };

  return (
    <form className="score-form" onSubmit={submit} aria-label={`Score for ${homeName} v ${awayName}`}>
      {!start?.lineups && <p className="small">Choose both teams’ lineups for this fixture. Court assignments appear after you select the Doubles 1 pair and Doubles 2 partner.</p>}
      <div className="lineups">
        {['home', 'away'].map(side => <LineupPicker key={side} team={side === 'home' ? home : away} format={format} value={lineups[side]} onChange={value => setLineups(old => ({ ...old, [side]: value }))} />)}
      </div>
      <p className="small">Enter each score with {homeName} first, then {awayName}.</p>
      {format.map(court => {
        const shown = checks[court.key].errors.filter(e => e !== SCORE_ERRORS.incomplete);
        return (
          <fieldset key={court.key} className="score-row" disabled={busy}>
            <legend>{court.label}</legend>
            <p className="small court-players">{names('home', court.key) || homeName} <span className="muted">v</span> {names('away', court.key) || awayName}</p>
            <CourtEntry court={court} value={courts[court.key]} onChange={v => setCourts(old => ({ ...old, [court.key]: v }))} homeName={homeName} awayName={awayName} />
            {shown.map(message => <p key={message} className="small warn-text" role="alert">{message}</p>)}
          </fieldset>
        );
      })}
      {total && <p className="score-preview">Encounter: <strong>{teamName(total.winner === 'home' ? home : away)}</strong> win {total.score} on courts · games {total.gamesHome}–{total.gamesAway}</p>}
      {!lineupsDone && <p className="small">Choose both lineups to submit.</p>}
      <Message error>{error}</Message>
      <button className="button small" disabled={busy || !complete}>{busy ? 'Saving…' : admin ? 'Save final result' : 'Submit score for approval'}</button>
    </form>
  );
}
