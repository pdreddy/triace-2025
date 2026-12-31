import { Icon } from '../../components/Icons';
import { CLUBS } from './rankingModel.js';

export function PlayerFilters({ query, setQuery, club, setClub, children }) {
  return (
    <div className="toolbar">
      <label className="search">
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label="Search players"
          placeholder="Search players…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <select aria-label="Club" value={club} onChange={(event) => setClub(event.target.value)}>
        {Object.entries(CLUBS).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {children}
      {(query || club !== 'all') && (
        <button
          className="secondary small"
          type="button"
          onClick={() => {
            setQuery('');
            setClub('all');
          }}
        >
          Clear search and club
        </button>
      )}
    </div>
  );
}
