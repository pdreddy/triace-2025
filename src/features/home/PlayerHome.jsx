import Court from '../../../triace/web/components/Court.jsx';
import { Link } from 'react-router-dom';
import { useTournament } from '../../hooks/useTournament';
import { Icon } from '@traice/ui';
import { MODULES } from '../modules';
import { FormatCard } from './FormatCard.jsx';
export default function PlayerHome() {
  const { user } = useTournament(), signedIn = user && !user.anonymous;
  return (
    <section className="page home">
      <header className="home-hero">
        <Court />
        <div className="home-intro"><p className="eyebrow">PPRC · All Formats</p>
        <h1>Player Home</h1>
        <p>{signedIn ? "See your next match and club standings." : "Choose a competition or sign in for your match schedule."}</p>
        {!signedIn && <p className="home-signin"><Link className="button small" to="/player-login">Player sign in</Link><Link className="secondary small" to="/admin/login">Organizer sign in</Link></p>}
        </div>
      </header>
      <nav className="club-links" aria-label="Club shortcuts">
        {user?.playerId && <Link to={`/pprc/${encodeURIComponent(user.playerId)}`}><Icon name="user" size={18}/>My profile</Link>}
        <Link to="/rules"><Icon name="register" size={18}/>Team registration</Link>
        <Link to="/rankings"><Icon name="ladder" size={18}/>Rankings</Link>
        <Link to="/pprc"><Icon name="users" size={18}/>Player directory</Link>
        <Link to="/partners"><Icon name="partner" size={18}/>Find a partner</Link>
        <Link to="/champions"><Icon name="trophy" size={18}/>Champions</Link>
      </nav>
      <h2 className="eyebrow">Competitions</h2>
      <div className="format-grid">
        {MODULES.map(format => <FormatCard key={format.id} format={format} />)}
      </div>
      {user?.admin && <p className="home-links"><Link to="/admin">TRIACE organizer dashboard →</Link><Link to="/ladder/admin">Ladder admin dashboard →</Link></p>}
    </section>
  );
}
export function ComingSoon({ name }) {
  return <section className="page not-found"><Icon name="ball" size={56} /><h1>{name} is <em>coming soon.</em></h1><p>This format is reserved and not open yet.</p><Link className="button" to="/home">All Formats <Icon name="arrow" size={18} /></Link></section>;
}
