import { PlayerName } from '../../components/Winners';

const Form = ({ results }) => (
  <span className="form">
    {results.map((r, i) => (
      <i key={i} className={r === 'W' ? 'win' : 'loss'}>
        {r}
      </i>
    ))}
  </span>
);
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const Names = ({ text, teamId }) =>
  String(text)
    .split('/')
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n, i) => (
      <span key={n}>
        {i > 0 && ' · '}
        <PlayerName name={n} teamId={teamId} />
      </span>
    ));
export const Members = ({ team, superSix = false }) => {
  const names = (superSix && team?.superSixMembers) || team?.members;
  return names ? (
    <small className="members">
      <Names text={names} teamId={team.teamId} />
    </small>
  ) : null;
};

export { Names, Form, signed };
