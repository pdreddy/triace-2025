import { useParams, Link } from 'react-router-dom';
import { useTournament } from '../hooks/useTournament';
import { SeasonList } from '../features/history/SeasonList.jsx';
import { seasonsOf } from '../data/seasons.js';
import { SeasonDetail } from '../features/history/SeasonDetail.jsx';
import { EmptyState } from '../components/UI';

export default function History() {
  const { seasonId } = useParams();
  const { data } = useTournament();
  if (!seasonId) return <SeasonList data={data} />;
  const season = seasonsOf(data)[seasonId];
  return season ? (
    <SeasonDetail key={season.id} season={season} />
  ) : (
    <section className="page">
      <EmptyState title="Season not found.">
        <Link className="secondary" to="/history">
          All seasons
        </Link>
      </EmptyState>
    </section>
  );
}
export { PageTabs } from '../features/history/PageTabs.jsx';
export { Members } from '../features/history/Members.jsx';
