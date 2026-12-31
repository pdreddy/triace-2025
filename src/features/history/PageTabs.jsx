import { Link } from 'react-router-dom';

export function PageTabs({ active }) {
  return (
    <nav className="subtabs" aria-label="Seasons">
      <Link to="/champions" className={active === 'champions' ? 'active' : ''}>
        Champions
      </Link>
      <Link to="/history" className={active === 'history' ? 'active' : ''}>
        Past seasons
      </Link>
    </nav>
  );
}
