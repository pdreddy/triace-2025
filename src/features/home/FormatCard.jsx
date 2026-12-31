import { Link } from 'react-router-dom';
import { Icon } from '@traice/ui';
import { TriaceFacts, LadderFacts } from './FormatFacts.jsx';
const FACTS = { triace: TriaceFacts, ladder: LadderFacts };

export function FormatCard({ format }) {
  const Facts = FACTS[format.id];
  return format.status === 'active' ? (
    <Link reloadDocument={format.id === 'triace'} className={`format-card ${format.id}`} to={format.path} aria-label={`Active ${format.name}`}>
      <small className="format-state">Active</small>
      <h2>{format.name}</h2>
      <p>{format.tagline}</p>
      {Facts && <Facts />}
      <span className="format-open">
        Open {format.name} <Icon name="arrow" size={16} />
      </span>
    </Link>
  ) : (
    <article className="format-card soon" aria-disabled="true">
      <small className="format-state">Coming Soon</small>
      <h2>{format.name}</h2>
      <p>This format is on its way.</p>
    </article>
  );
}
