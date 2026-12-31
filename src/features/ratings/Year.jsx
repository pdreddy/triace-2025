import { useState } from 'react';
import { fetchYear } from '../../services/pprc';
import { MatchRow } from './MatchRow.jsx';

// A year that opens on click and loads its matches only then.
function Year({ id, year, count, skip }) {
  const [state, setState] = useState({ open: false, items: null, error: '' });
  async function toggle(event) {
    const open = event.currentTarget.open;
    setState((s) => ({ ...s, open }));
    if (open && !state.items) {
      try {
        const all = await fetchYear(id, year);
        setState((s) => ({ ...s, items: all.filter((h) => !skip.has(`${h.matchId}|${h.court}|${h.ts}`)) }));
      } catch (e) {
        setState((s) => ({ ...s, error: e.message }));
      }
    }
  }
  return (
    <details className="history-year" onToggle={toggle} data-testid={`pprc-year-${year}`}>
      <summary>
        {year}{' '}
        <span className="muted">
          · {count} {count === 1 ? 'match' : 'matches'}
        </span>
      </summary>
      {state.error && <p className="small warn-text">{state.error}</p>}
      {state.open && !state.items && !state.error && <p className="small">Loading…</p>}
      {state.items && (
        <ul className="history">
          {state.items.map((h, i) => (
            <MatchRow key={`${h.matchId}-${h.court}-${i}`} h={h} />
          ))}
        </ul>
      )}
    </details>
  );
}

export { Year };
