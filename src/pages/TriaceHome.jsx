import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { useRulesAccess } from '../hooks/useRulesAccess';
import Court from '../components/Court';
import { Icon } from '../components/Icons';
import { FixtureCard, teamIndex, teamName } from '../components/League';
import { orderedTiers } from '@traice/core/tournament.js';
import { standings } from '@traice/core/league.js';
import { groupTeamIndex } from '@traice/core/leagueGroups.js';
import { groupTeamCode } from '../components/leagueTeams';

const KEY = 'triace-my-team';
const saved = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const leagueFixtures = list => Object.values(list || {}).filter(f => f && f.home && !f.stage && !f.challenge);

// Follow your team (kept on this device): place, record and the next match.
function MyTeam({ data, teams, competitions }) {
  const [id, setId] = useState(saved);
  const choose = value => { setId(value); try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); } catch { /* private mode */ } };
  const comp = competitions.find(([, list]) => list.some(f => f.home === id || f.away === id));
  const mine = comp?.[1].filter(f => f.home === id || f.away === id).sort((a, b) => a.round - b.round) || [];
  const row = comp && standings([...new Set(comp[1].flatMap(f => [f.home, f.away]))].map(t => teams.get(t)).filter(Boolean), data.fixtures[comp[0]], data.leagueRules).find(r => r.team.teamId === id);
  const next = mine.find(f => f.status !== 'final');
  return (
    <section className={id ? 'my-team chosen' : 'my-team'}>
      <header>
        <h2>{id && teams.get(id) ? teamName(teams.get(id)) : 'Follow your team'}</h2>
        <div className="field">
          <label htmlFor="myTeam">{id ? 'Change team' : 'Your team'}</label>
          <select id="myTeam" value={id} onChange={e => choose(e.target.value)}>
            <option value="">Choose team</option>
            {[...teams.values()].filter(t => competitions.some(([, list]) => list.some(f => f.home === t.teamId || f.away === t.teamId))).map(t => <option key={t.teamId} value={t.teamId}>{t.groupSlot ? `${groupTeamCode(t)} ${teamName(t)}` : teamName(t)}</option>)}
          </select>
        </div>
      </header>
      {id && row ? (
        <>
          <dl className="facts">
            <div><dt>Place</dt><dd>{row.played ? row.position : '–'}</dd></div>
            <div><dt>Won and lost</dt><dd>{row.won}–{row.lost}</dd></div>
            <div><dt>Matches to go</dt><dd>{mine.filter(f => f.status !== 'final').length}</dd></div>
          </dl>
          {next ? <div className="next"><h3>Next match</h3><FixtureCard fixture={next} teams={teams} mine compact /></div> : <p>All league matches are played.</p>}
        </>
      ) : <p>See your next match, place and record here. Saved on this device only.</p>}
    </section>
  );
}

// The TRIACE front door: the court, where the season is, and one card for every tool (registration, league, players ...).
export default function TriaceHome() {
  const { data } = useTournament();
  const { accepted } = useRulesAccess();
  const tiers = orderedTiers(data?.tierConfig || {});
  const teams = new Set(Object.values(data?.tiers || {}).flatMap(tier => Object.keys(tier.teams || {}))).size;
  const fixtures = Object.values(data?.fixtures || {}).flatMap(tier => Object.values(tier || {})).filter(f => f && f.home);
  const played = fixtures.filter(f => f.status === 'final').length;
  const teamMap = new Map([...teamIndex(data), ...groupTeamIndex(data)]);
  const competitions = Object.entries(data?.fixtures || {}).map(([id, list]) => [id, leagueFixtures(list)]).filter(([, list]) => list.length);
  // The round being played in each competition: the first one that still has an open match.
  const current = competitions.map(([id, list]) => {
    const open = list.filter(f => f.status !== 'final');
    const round = open.length ? Math.min(...open.map(f => f.round)) : Math.max(...list.map(f => f.round));
    return [id, round, list.filter(f => f.round === round).sort((a, b) => a.id.localeCompare(b.id))];
  });
  const latest = competitions.flatMap(([id, list]) => list.filter(f => f.status === 'final').map(f => ({ ...f, tierId: f.tierId ?? id })))
    .sort((a, b) => (b.result?.approvedAt || 0) - (a.result?.approvedAt || 0)).slice(0, 6);
  const open = data?.settings?.registrationEnabled !== false;
  const moment = !data ? 'Loading the season…' : fixtures.length ? `${played} of ${fixtures.length} league matches played` : open ? 'Registration is open' : 'Registration is closed';
  const tools = [
    ['/register', 'register', 'Register a team', open ? 'Three players, one team. Read the rules first.' : 'Registration is closed.', !accepted && open ? '/rules/register' : '/register'],
    ['/schedule', 'calendar', 'Schedule', 'Every match by round, with deadlines', '/schedule'],
    ['/scoring', 'register', 'Enter score', 'Captains and the admin', '/scoring'],
    ['/league', 'trophy', 'League', 'Standings and results', '/league'],
    ['/tiers', 'trophy', 'Tier list', `${teams} team${teams === 1 ? '' : 's'} in ${tiers.length || 'the'} tier${tiers.length === 1 ? '' : 's'}`, '/tiers'],
    ['/players', 'users', 'Players', 'Every player and their ratings', '/players'],
    ['/partners', 'partner', 'Find a partner', 'Players and teams looking for each other', '/partners'],
    ['/rankings', 'ladder', 'Rankings', 'PPRC ratings across the club', '/rankings'],
    ['/champions', 'trophy', 'Champions', 'Past seasons and winners', '/champions'],
    ['/rules', 'rules', 'Rules', 'Format, tiers, scoring and playoffs', '/rules'],
    ['/captain', 'user', 'Captain sign in', 'Enter scores and manage your team', '/captain']
  ];
  return (
    <div className="triace-home">
      <section className="court-hero">
        <Court />
        <div>
          <h1>TriAce Tennis</h1>
          <p>{moment}</p>
          <div className="actions">
            {fixtures.length
              ? <><Link className="button ball" to="/scoring">Enter score</Link><Link className="button line" to="/schedule">Schedule</Link></>
              : <><Link className="button ball" to={tools[0][5]}>{open ? 'Register a team' : 'See the tier list'}</Link><Link className="button line" to="/league">League</Link></>}
          </div>
        </div>
      </section>
      {data && fixtures.length > 0 && (
        <section className="progress" aria-label="Season progress">
          <p><b>{played}</b> of {fixtures.length} league matches played</p>
          <progress max={fixtures.length} value={played} />
        </section>
      )}
      {data && <MyTeam data={data} teams={teamMap} competitions={competitions} />}
      {data && current.length > 0 && (
        <section>
          <header className="section-head"><h2>This round</h2><Link to="/league">Full league</Link></header>
          <div className="two">
            {current.map(([id, round, list]) => (
              <div key={id}>
                <h3>{id === 'group-a' ? 'Group A' : id === 'group-b' ? 'Group B' : data.tierConfig?.[id]?.name || id} · Round {round}</h3>
                <div className="fixture-list one">{list.map(f => <FixtureCard key={f.id} fixture={f} teams={teamMap} compact />)}</div>
              </div>
            ))}
          </div>
        </section>
      )}
      {data && (
        <section>
          <header className="section-head"><h2>Latest results</h2><Link to="/league">All results</Link></header>
          {latest.length
            ? <div className="fixture-list">{latest.map(f => <FixtureCard key={`${f.tierId}:${f.id}`} fixture={f} teams={teamMap} compact />)}</div>
            : <p>No results yet. The first one shows up here.</p>}
        </section>
      )}
      <section aria-label="TRIACE tools">
        <div className="tool-grid">
          {tools.map(([to, icon, title, text, link]) => (
            <Link key={to} className="tool-card" to={link}>
              <Icon name={icon} size={22} />
              <h3>{title}</h3>
              <p>{text}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
