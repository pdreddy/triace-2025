import { Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { useRulesAccess } from '../hooks/useRulesAccess';
import Court from '../components/Court';
import { Icon } from '../components/Icons';
import { orderedTiers } from '@traice/core/tournament.js';

// The TRIACE front door: the court, where the season is, and one card for every tool (registration, league, players ...).
export default function TriaceHome() {
  const { data } = useTournament();
  const { accepted } = useRulesAccess();
  const tiers = orderedTiers(data?.tierConfig || {});
  const teams = new Set(Object.values(data?.tiers || {}).flatMap(tier => Object.keys(tier.teams || {}))).size;
  const fixtures = Object.values(data?.fixtures || {}).flatMap(tier => Object.values(tier || {})).filter(f => f && f.home);
  const played = fixtures.filter(f => f.status === 'final').length;
  const open = data?.settings?.registrationEnabled !== false;
  const moment = !data ? 'Loading the season…' : fixtures.length ? `${played} of ${fixtures.length} league matches played` : open ? 'Registration is open' : 'Registration is closed';
  const tools = [
    ['/register', 'register', 'Register a team', open ? 'Three players, one team. Read the rules first.' : 'Registration is closed.', !accepted && open ? '/rules' : '/register'],
    ['/league', 'calendar', 'League', 'Fixtures, scores and standings', '/league'],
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
            <Link className="button ball" to={tools[0][5]}>{open ? 'Register a team' : 'See the tier list'}</Link>
            <Link className="button line" to="/league">League</Link>
          </div>
        </div>
      </section>
      {data && fixtures.length > 0 && (
        <section className="progress" aria-label="Season progress">
          <p><b>{played}</b> of {fixtures.length} league matches played</p>
          <progress max={fixtures.length} value={played} />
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
