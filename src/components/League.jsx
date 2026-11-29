import { useState } from 'react';
import { Link } from 'react-router-dom';
import { canEnterScore, ScoreForm } from './ScoreEntry';
import { groupTeamCode, playerName, teamName } from './leagueTeams';
import { GroupPlayerNames } from './LeagueGroups';
import { Icon } from './Icons';
import { FORMATS, matchPlayers, playoffSpots, isOverdue, onTime } from '../../functions/lib/league.js';

export { playerName, teamIndex, teamName } from './leagueTeams';

// Calendar dates (YYYY-MM-DD) shown in the viewer's language, e.g. "Sat 11 Jan".
export const shortDate = date => (date ? new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const tally = matches => [matches.filter(m => m.winner === 'home').length, matches.filter(m => m.winner === 'away').length];

function TeamLink({ team, winner, archived }) {
  if (!team) return <span className="fixture-team tbd">To be decided</span>;
  const className = `fixture-team${winner ? ' winner' : ''}`;
  const label = team.groupSlot ? <strong>{teamName(team)}</strong> : teamName(team);
  const captain = archived || (team.groupSlot && !team.registrationId)
    ? <span className={className}>{label}</span>
    : <Link className={className} to={`/team/${team.registrationId || team.teamId}`}>{label}</Link>;
  return team.groupSlot ? <GroupPlayerNames team={team} captain={captain} stacked /> : captain;
}

export function LeagueSeasonNav({ history = false }) {
  return (
    <nav className="subtabs league-season-nav" aria-label="League seasons">
      <Link to="/league" className={history ? undefined : 'active'} aria-current={history ? undefined : 'page'}>Current season</Link>
      <Link to="/history" className={history ? 'active' : undefined} aria-current={history ? 'page' : undefined}>History</Link>
    </nav>
  );
}

const STATUS = { scheduled: 'Scheduled', submitted: 'Awaiting approval', final: 'Final', pending: 'Waiting for opponents' };

export function FixtureCard({ fixture, teams, mine = false, admin = false, onSubmit, onReview, onMove, archived = false, compact = false }) {
  const [open, setOpen] = useState(false), [due, setDue] = useState(fixture.dueBy || '');
  const overdue = !archived && isOverdue(fixture), late = fixture.status === 'final' && fixture.dueBy && !onTime(fixture);
  const shown = fixture.result || fixture.submission, [h, a] = shown ? tally(shown.matches) : [null, null];
  const format = FORMATS[fixture.format || 'rr'];
  const players = { home: matchPlayers(fixture, 'home'), away: matchPlayers(fixture, 'away') };
  const canEnter = canEnterScore(fixture, admin, mine);
  const sideName = side => teamName(teams.get(fixture[side]));
  const who = (side, key) => (players[side]?.[key] ? players[side][key].map(r => playerName(teams.get(fixture[side]), r)).join(' + ') : sideName(side));
  const score = <span className="fixture-score">{shown ? <><b>{h}</b>–<b>{a}</b></> : 'vs'}</span>;
  const status = <span className={`status ${fixture.status}`}>{compact && fixture.status === 'final' ? 'Completed' : STATUS[fixture.status]}{late ? ' · late' : ''}</span>;
  const side = key => <TeamLink team={teams.get(fixture[key])} winner={fixture.result?.winner === key} archived={archived} />;
  const matchup = <div className="fixture-main">
    {compact ? <div className="group-fixture-side"><small>Home</small>{side('home')}</div> : side('home')}
    {score}
    {compact ? <div className="group-fixture-side away"><small>Away</small>{side('away')}</div> : side('away')}
  </div>;
  return (
    <article className={`fixture-card ${fixture.status}${compact ? ' group-fixture' : ''}${mine ? ' mine' : ''}${fixture.stage === 'final' ? ' grand' : ''}${overdue ? ' overdue' : ''}`}>
      {compact ? <div className="group-fixture-summary">
        {matchup}
        {status}
      </div> : <div className="fixture-top">
        <span className={`pill${fixture.challenge ? ' warn' : ''}`}>{fixture.label || `Round ${fixture.round}`}</span>
        {fixture.dueBy && <span className={`due${overdue ? ' overdue' : ''}`}>{overdue ? 'Overdue · ' : 'Due '}{shortDate(fixture.dueBy)}</span>}
        {status}
      </div>}
      {!compact && matchup}
      {compact && fixture.dueBy && <span className={`due${overdue ? ' overdue' : ''}`}>{overdue ? 'Overdue · ' : 'Due '}{shortDate(fixture.dueBy)}</span>}
      {shown && (
        <ul className="fixture-matches">
          {shown.matches.map(m => m.winner && (
            <li key={m.key}>
              <span>{format.find(c => c.key === m.key)?.label || 'Super tiebreak'}</span>
              <b>{who(m.winner, m.key)}</b>
              <em>{m.score}</em>
              {players.home && players.home[m.key] && <small>def. {who(m.winner === 'home' ? 'away' : 'home', m.key)}</small>}
            </li>
          ))}
        </ul>
      )}
      {fixture.status === 'submitted' && <p className="small">Submitted by the {sideName(fixture.submission.side)} captain.</p>}
      {onReview && fixture.status === 'submitted' && (
        <div className="fixture-actions">
          <button type="button" className="button small" onClick={() => onReview(true)}>Approve</button>
          <button type="button" className="danger" onClick={() => onReview(false)}>Reject</button>
        </div>
      )}
      {admin && onMove && !archived && fixture.status !== 'final' && (
        <details className="move-due">
          <summary>Change deadline</summary>
          <div className="inline-form">
            <div className="field"><label htmlFor={`due-${fixture.tierId}-${fixture.id}`}>New deadline</label><input id={`due-${fixture.tierId}-${fixture.id}`} type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
            <button type="button" className="secondary small" disabled={!due || due === fixture.dueBy} onClick={() => onMove(due)}>Save</button>
          </div>
        </details>
      )}
      {canEnter && onSubmit && (
        <>
          <button type="button" className="text-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'back' : 'register'} size={16} />{open ? 'Close' : admin ? (fixture.status === 'final' ? 'Correct result' : 'Enter result') : fixture.status === 'submitted' ? 'Change submitted score' : 'Submit score'}
          </button>
          {open && <ScoreForm fixture={fixture} teams={teams} admin={admin} onSubmit={async entry => { await onSubmit(entry); setOpen(false); }} />}
        </>
      )}
    </article>
  );
}

export function Bracket({ fixtures, teams, mine = new Set(), admin = false, onSubmit, archived = false }) {
  const stages = fixtures.filter(f => f.stage).sort((a, b) => a.order - b.order);
  const early = stages.filter(f => f.stage !== 'final'), final = stages.find(f => f.stage === 'final');
  return (
    <div className="bracket-view">
      <div className="bracket-col">{early.map(f => <FixtureCard key={f.id} fixture={f} teams={teams} mine={mine.has(f.home) || mine.has(f.away)} admin={admin} archived={archived} onSubmit={onSubmit && (entry => onSubmit(f, entry))} />)}</div>
      <span className="bracket-arrow" aria-hidden="true"><Icon name="arrow" size={28} /></span>
      <div className="bracket-col">{final && <FixtureCard fixture={final} teams={teams} mine={mine.has(final.home) || mine.has(final.away)} admin={admin} archived={archived} onSubmit={onSubmit && (entry => onSubmit(final, entry))} />}</div>
    </div>
  );
}

const signed = value => value > 0 ? `+${value}` : value;

export function StandingsTable({ rows, highlight = new Set(), rules, archived = false, group = false }) {
  const spots = group ? 0 : playoffSpots(rows.length, rules);
  return (
    <div className="table-wrap">
      <table className={`standings league-table${group ? ' group-table' : ''}`}>
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col" className="num">{group ? <abbr title="Matches played">M</abbr> : 'P'}</th><th scope="col" className="num">W</th><th scope="col" className="num">L</th>{group ? <><th scope="col" className="num">Game +/−</th><th scope="col" className="num">Singles +/−</th></> : <><th scope="col" className="num matches-col">Courts</th><th scope="col" className="num matches-col">Games</th></>}<th scope="col" className="num">Pts</th>{!group && <th scope="col" className="form-col">Form</th>}</tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.team.teamId} className={`${row.position <= spots ? 'qualify' : ''}${row.position === spots ? ' cutoff' : ''}${highlight.has(row.team.teamId) ? ' mine' : ''}`}>
              <td className="rank-cell">{row.position}</td>
              <td>{row.swappedBy && <span className="swap" title="Place changed by a challenge" aria-label="Place changed by a challenge">⇅ </span>}{group ? <><b>{groupTeamCode(row.team)}</b><small className="group-captain"><GroupPlayerNames team={row.team} /></small></> : archived ? <b>{teamName(row.team)}</b> : <Link to={`/team/${row.team.teamId}`}><b>{teamName(row.team)}</b></Link>}</td>
              <td className="num">{row.played}</td>
              <td className="num">{row.won}</td>
              <td className="num">{row.lost}</td>
              {group ? <><td className="num">{signed(row.gameDiff)}</td><td className="num">{signed(row.singlesDiff)}</td></> : <>
                <td className="num matches-col">{row.courtsWon ?? row.matchesWon}–{row.courtsLost ?? row.matchesLost}</td>
                <td className="num matches-col">{row.gamesWon}–{row.gamesLost}</td>
              </>}
              <td className="num strong">{row.points}</td>
              {!group && <td className="form-col"><span className="form">{row.form.map((r, i) => <i key={i} className={r === 'W' ? 'win' : 'loss'}>{r}</i>)}</span></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-note">{!group && (!archived || rules?.playoffThreshold < 99) ? `Top ${spots} qualify for the playoffs · ` : ''}{rules?.pointsPerWin ?? 1} {(rules?.pointsPerWin ?? 1) === 1 ? 'point' : 'points'} per encounter win · ties: head-to-head, court difference, game difference, games won.{!group && ' · ⇅ place changed by a challenge.'}</p>
    </div>
  );
}
