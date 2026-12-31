import { useState } from 'react';
import { useEarlyBird } from '../../hooks/useEarlyBird';
import { Icon } from '../../components/Icons';
import { formatUtr } from '@traice/core/tournament.js';
import LoginCard from '../../components/LoginCard';
import { Link } from 'react-router-dom';

function Success({ result, config, onAgain }) {
  const [saved, setSaved] = useState(!result.login); // must confirm the login is saved before leaving
  const { bird } = useEarlyBird();
  const listed =
    result.listedTiers?.length > 1 ? 'GOAT and Rising' : config[result.assignedTier]?.name || result.assignedTier;
  return (
    <section className="page success-screen" role="status">
      <span className="success-icon">
        <Icon name="check" size={40} />
      </span>
      <p className="eyebrow">Registration complete</p>
      <h1>
        You’re in the <em>draw.</em>
      </h1>
      <p>
        Team registered successfully! Listed in {listed}, combined UTR {formatUtr(result.combinedUtr)}.
      </p>
      {result.waitlisted?.length > 0 && (
        <div className="early-bird late waitlist-note" role="status">
          <span className="pill">Waitlist</span>
          <span>
            <strong>
              {result.waitlisted.length > 1 && result.waitlisted.length === (result.listedTiers || []).length
                ? 'Both tiers are full, so you are on the waitlist.'
                : 'This tier is full, so you are on the waitlist.'}
            </strong>{' '}
            {result.waitlisted.map((w) => `${config[w.tierId]?.name || w.tierId}: #${w.position}`).join(' · ')}.
            Your registration is saved. If a place opens you move up automatically and the tournament admin will
            message you on WhatsApp. Keep your login safe.
          </span>
        </div>
      )}
      {(bird.phase === 'open' || bird.phase === 'late') && (
        <p className={`early-bird ${bird.phase}`}>
          <span className="pill">{bird.phase === 'open' ? 'Early bird' : 'After early bird'}</span>
          <span>{bird.phase === 'open' ? 'You registered during the early-bird period.' : bird.detail}</span>
        </p>
      )}
      <dl className="success-facts">
        <div>
          <dt>Combined UTR</dt>
          <dd>{formatUtr(result.combinedUtr)}</dd>
        </div>
        <div>
          <dt>Registration ID</dt>
          <dd className="mono">{result.teamId}</dd>
        </div>
      </dl>
      {result.loginPending && (
        <div className="early-bird late" role="status">
          <span className="pill">Login pending</span>
          <span>
            <strong>Your team is registered.</strong> We couldn’t create your captain login automatically. The
            tournament admin will send it to you; keep your Registration ID below.
          </span>
        </div>
      )}
      {result.login && <LoginCard login={result.login} teamLabel={`${result.captainName || 'your'}’s team`} />}
      {result.login && (
        <label className="checkbox saved-check">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          <span>I’ve saved my username and password</span>
        </label>
      )}
      <div className="success-actions">
        <Link
          className="button"
          aria-disabled={!saved}
          tabIndex={saved ? undefined : -1}
          to={`/team/${result.teamId}`}
        >
          Open my team <Icon name="arrow" size={18} />
        </Link>
        <Link className="secondary" to="/tiers" aria-disabled={!saved} tabIndex={saved ? undefined : -1}>
          View the lineup
        </Link>
        <button type="button" className="secondary" disabled={!saved} onClick={onAgain}>
          Register another team
        </button>
      </div>
    </section>
  );
}

export { Success };
