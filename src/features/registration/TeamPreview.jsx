import { formatUtr } from '@traice/core/tournament.js';
import { UtrMeter, Message } from '../../components/UI';
import { PLAYERS, rating } from './model.js';

function TeamPreview({
  combined,
  selectedTier,
  assignedLabel,
  complete,
  eligibleTiers,
  goatShortfall,
  active,
  filled,
  players,
  gap,
  blockers,
}) {
  return (
    <>
      <aside className="preview" aria-label="Your team at a glance">
        <div className="preview-score">
          <div>
            <p className="eyebrow">Your team at a glance</p>
            <output aria-label="Combined UTR">{formatUtr(combined)}</output>
            <span className="preview-unit">Combined UTR</span>
          </div>
          <p className="assignment" role="status">
            {selectedTier === 'higher' ? 'Automatic placement' : 'Selected preference outcome'}:{' '}
            <strong>{assignedLabel}</strong>
          </p>
        </div>
        <p className="eligibility-summary" role="status">
          <strong>UTR eligibility:</strong>{' '}
          {complete
            ? eligibleTiers.length
              ? eligibleTiers.map((t) => t.name).join(' · ')
              : 'No active tier at this UTR'
            : 'Enter all three UTRs'}
          {goatShortfall > 0 && ` · GOAT needs ${formatUtr(goatShortfall)} more`}
        </p>
        <UtrMeter tiers={active} value={combined} />
        <ul className="preview-players">
          {PLAYERS.map((p) => (
            <li key={p.key} className={filled(p.key) ? 'done' : ''}>
              <span>{p.title}</span>
              <b>{players[p.key].name.trim() || '—'}</b>
              <em>
                {rating(players[p.key], gap).averaged && <small>avg</small>}
                {formatUtr(rating(players[p.key], gap).value)}
              </em>
            </li>
          ))}
        </ul>
        <div className="preview-notes">
          <p>
            <strong>Rating rule.</strong> Each player counts at the higher of singles or doubles UTR. If the two
            are more than {formatUtr(gap)} apart, their average counts instead.
          </p>
          <p>
            <strong>Privacy.</strong> The captain’s first name and all three UTRs are public. The admin controls
            whether Ace names are masked.
          </p>
        </div>
        {blockers.map((text) => (
          <Message key={text}>{text}</Message>
        ))}
      </aside>
    </>
  );
}

export { TeamPreview };
