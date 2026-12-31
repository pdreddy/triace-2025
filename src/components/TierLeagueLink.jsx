import { Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { orderedTiers } from '@traice/core/tournament.js';

// The Schedule and Enter score pages are the front door for both formats. The group tournament is shown on the page itself;
// when the tier league also has teams or fixtures, this points to its own schedule or score view in the League.
export default function TierLeagueLink({ view }) {
  const { data } = useTournament();
  const tier = orderedTiers(data?.tierConfig || {}).find(t => Object.keys(data?.tiers?.[t.id]?.teams || {}).length || Object.keys(data?.fixtures?.[t.id] || {}).length);
  if (!tier) return null;
  return <p className="notice">Also running: the tier league. <Link to={`/league?competition=${tier.id}&view=${view}`}>{view === 'score' ? 'Enter a tier league score' : 'Open the tier league schedule'}</Link></p>;
}
