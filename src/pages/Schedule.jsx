import { useState } from 'react';
import { FixtureCard, shortDate, teamName } from '../components/League';
import TierLeagueLink from '../components/TierLeagueLink';
import { useGroups, groupLetter } from '../features/useGroups';
import { groupIds } from '@traice/core/leagueGroups.js';

const SHOWS = [['all', 'All'], ['open', 'To play'], ['done', 'Played']];
function Choice({ label, options, value, onChange }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}</div>
    </div>
  );
}

// The 2026 schedule: pick a group, jump to a round, see every match with its deadline.
export default function Schedule() {
  const { ready, teams, mine, fixtures, code, roster } = useGroups();
  const [group, setGroup] = useState('group-a'), [team, setTeam] = useState(''), [show, setShow] = useState('all');
  const all = fixtures[group];
  const rounds = [...new Set(all.map(f => f.round))];
  const open = all.filter(f => f.status !== 'final');
  const now = open.length ? Math.min(...open.map(f => f.round)) : rounds.at(-1);
  const due = round => all.filter(f => f.round === round).map(f => f.dueBy).filter(Boolean).sort()[0];
  const visible = f => (!team || f.home === team || f.away === team) && (show === 'all' || (show === 'done') === (f.status === 'final'));
  const shown = all.filter(visible);
  const bye = round => { const playing = new Set(all.filter(f => f.round === round).flatMap(f => [f.home, f.away])); return roster(group).find(t => !playing.has(t.teamId)); };
  const jump = round => document.getElementById(`round-${round}`)?.scrollIntoView({ block: 'start' });
  return (
    <section className="page s26">
      <header className="page-head">
        <p className="eyebrow">2026 season</p>
        <h1>Schedule</h1>
        <p>Teams of three. Every match is two doubles and one singles, due by its deadline.</p>
      </header>
      <div className="s26-filters">
        <Choice label="Group" options={groupIds.map(id => [id, `Group ${groupLetter(id)}`])} value={group} onChange={id => { setGroup(id); setTeam(''); }} />
        <Choice label="Show" options={SHOWS} value={show} onChange={setShow} />
        <div className="field">
          <label htmlFor="teamFilter">Team</label>
          <select id="teamFilter" value={team} onChange={e => setTeam(e.target.value)}>
            <option value="">All teams</option>
            {roster(group).map(t => <option key={t.teamId} value={t.teamId}>{code(t.teamId)} {teamName(t)}</option>)}
          </select>
        </div>
      </div>
      <TierLeagueLink view="schedule" />
      {!ready && <div className="skeleton-list" aria-busy="true">{[0, 1].map(i => <div key={i} className="skeleton-card" />)}</div>}
      {ready && !all.length && <p className="notice">No fixtures yet. The organiser creates them in the admin, under League.</p>}
      {rounds.length > 0 && (
        <nav className="s26-rounds" aria-label="Jump to round">
          {rounds.map(r => <button key={r} type="button" aria-label={`Round ${r}`} aria-current={r === now ? 'true' : undefined} onClick={() => jump(r)}>{r}</button>)}
        </nav>
      )}
      {rounds.map(round => {
        const list = shown.filter(f => f.round === round), skipped = bye(round);
        const showBye = show !== 'done' && skipped && (!team || team === skipped.teamId);
        if (!list.length && !(showBye && team)) return null;
        return (
          <section key={round} id={`round-${round}`} className="s26-round">
            <h2>Round {round}{round === now && <em>{open.length ? 'Next up' : 'Last round'}</em>}{due(round) && <small>Due {shortDate(due(round))}</small>}</h2>
            <div className="fixture-list">{list.map(f => <FixtureCard key={f.id} fixture={f} teams={teams} mine={mine(f.home) || mine(f.away)} compact />)}</div>
            {showBye && <p className="s26-bye"><b>Bye</b> {code(skipped.teamId)} {teamName(skipped)}</p>}
          </section>
        );
      })}
      {ready && all.length > 0 && !shown.length && <p className="notice">No matches here. Try another filter.</p>}
    </section>
  );
}
