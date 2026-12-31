import { signed } from './format.js';

// One played court: which game it was (club, season, league or playoffs), the date, the result and the people.
function MatchRow({ h }) {
  return (
    <li className={h.won ? 'win' : 'loss'} data-testid="pprc-match">
      <span className="history-result">{h.won ? 'W' : 'L'}</span>
      <div>
        <span className={`pill game-${h.club}`}>{h.competition}</span> <b>{h.court}</b>{' '}
        <span className="muted">
          · {h.seasonLabel} · {h.stageLabel} · {h.date}
        </span>
        <p>
          {h.partnerName ? `With ${h.partnerName} ` : ''}
          {h.won ? 'beat' : 'lost to'} {h.opponentNames.join(' + ')}{' '}
          {h.opponentTeam && <span className="muted">({h.opponentTeam})</span>}
        </p>
      </div>
      <em>{h.games}</em>
      <span className={`change ${h.change > 0 ? 'up' : h.change < 0 ? 'down' : ''}`}>{signed(h.change)}</span>
    </li>
  );
}

export { MatchRow };
