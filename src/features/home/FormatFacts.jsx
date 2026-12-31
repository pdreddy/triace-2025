import { useTournament, useMyTeams } from '../../hooks/useTournament';
import { formatInZone } from '@ladder/core/time.js';
import { triaceSummary } from '../triace/summary';
import { useLadder } from '@ladder/web/LadderContext.jsx';
import { ladderSummary } from '@ladder/web/selectors.js';

const Fact = ({ label, children }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
function TriaceFacts() {
  const { data, user } = useTournament(),
    teams = useMyTeams();
  if (!data) return <p className="format-note">Loading TRIACE…</p>;
  const summary = Object.keys(teams)
    .map((id) => triaceSummary(data, id))
    .find(Boolean);
  if (!summary)
    return (
      <p className="format-note">
        {user?.captain || user?.admin
          ? 'No team is registered to this sign-in.'
          : 'Captains: sign in to see your team, tier and next fixture here.'}
      </p>
    );
  return (
    <dl className="format-facts">
      <Fact label="Team">{summary.name}</Fact>
      <Fact label="Tier">{summary.tier}</Fact>
      <Fact label="Next fixture">
        {summary.next
          ? `v ${summary.next.opponent}${summary.next.dueBy ? ` · by ${summary.next.dueBy}` : ''}`
          : 'None scheduled'}
      </Fact>
      <Fact label="Record">{summary.record || 'No results yet'}</Fact>
    </dl>
  );
}
function LadderFacts() {
  const { loading, error, season, seasonId, playerId, signedIn, rules } = useLadder();
  if (loading) return <p className="format-note">Loading the ladder…</p>;
  if (error) return <p className="format-note">The ladder is unavailable right now.</p>;
  if (!seasonId) return <p className="format-note">No ladder season has been created yet.</p>;
  const summary = ladderSummary(season, playerId);
  if (!summary)
    return (
      <p className="format-note">
        {signedIn
          ? 'Your sign-in is not linked to a ladder player yet. Ask an organizer.'
          : `${Object.keys(season?.players || {}).length} players on the ladder. Sign in to see your position.`}
      </p>
    );
  return (
    <dl className="format-facts">
      <Fact label="Rank">
        #{summary.rank} of {summary.players}
      </Fact>
      <Fact label="Points">{summary.points}</Fact>
      <Fact label="UTR">{Number.isFinite(summary.utr) ? summary.utr.toFixed(2) : '—'}</Fact>
      <Fact label="Pending challenges">{summary.pending}</Fact>
      <Fact label="Next deadline">
        {summary.nextDeadline ? formatInZone(summary.nextDeadline, rules.deadline.timezone) : 'None'}
      </Fact>
    </dl>
  );
}

export { LadderFacts, TriaceFacts };
