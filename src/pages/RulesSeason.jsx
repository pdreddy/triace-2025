import { Fragment } from 'react';
import { Link } from 'react-router-dom';

const TIERS = [['goat', 'GOAT', 1], ['aces', 'Rising Aces', 4]];
const nth = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

const Section = ({ id, icon, title, lead, children }) => (
  <section id={id} className="s26-rule">
    <h2><span aria-hidden="true">{icon}</span> {title}</h2>
    <p className="lead">{lead}</p>
    {children}
  </section>
);
const Order = ({ courts }) => (
  <ol className="s26-order">
    {courts.map(([name, note, pairs, not]) => (
      <li key={name}>
        <div><h3>{name}</h3><p>{note}</p></div>
        <p className="s26-pairs">
          {pairs.map((p, i) => <Fragment key={p}>{i > 0 && ' or '}<b>{p}</b></Fragment>)}
          {not && <s>{not}</s>}
        </p>
      </li>
    ))}
  </ol>
);
// One playoff tier with its places: 1st to 3rd (or 4th to 6th) of each group, then the final.
function Bracket({ name, first }) {
  const game = (title, a, b) => <div className="s26-game"><h4>{title}</h4><div className="s26-seat"><span>{a}</span></div><div className="s26-seat"><span>{b}</span></div></div>;
  const place = (g, n) => `${nth[n]} in Group ${g}`;
  return (
    <article className="s26-bracket">
      <header>
        <h3>{name}</h3>
        <p>{nth[first]} to {nth[first + 2]} in each group. {nth[first]} skips to the semifinals.</p>
      </header>
      <div className="s26-stages">
        <div>{game('Match 1', place('A', first + 2), place('B', first + 1))}{game('Match 2', place('A', first + 1), place('B', first + 2))}</div>
        <div>{game('Semifinal 1', place('A', first), 'Winner of Match 1')}{game('Semifinal 2', place('B', first), 'Winner of Match 2')}</div>
        <div>{game('Final', 'Winner of Semifinal 1', 'Winner of Semifinal 2')}</div>
      </div>
    </article>
  );
}

// The TriAce 2026 rules: round robin, singles minimum, playoffs.
export default function RulesSeason() {
  return (
    <section className="page s26 s26-rules">
      <header className="page-head">
        <p className="eyebrow">2026 season</p>
        <h1>Rules</h1>
        <p>18 teams of three, two groups, two playoff champions.</p>
      </header>
      <nav className="s26-rule-nav" aria-label="Rules sections">
        <a href="#round-robin">🎾 Round robin</a>
        <a href="#eligibility">✅ Singles minimum</a>
        <a href="#brackets">🏆 Playoffs</a>
        <a href="#playoff-match">🔥 Playoff match</a>
      </nav>
      <Section id="round-robin" icon="🎾" title="Round robin" lead="Each team meets the 8 others in its group once and has one bye. Win two of the three courts to win the match.">
        <Order courts={[
          ['Doubles 1', 'Any two players.', ['P1 + P2']],
          ['Doubles 2', 'The third player with either Doubles 1 player. The same pair cannot play twice.', ['P1 + P3', 'P2 + P3'], 'P1 + P2'],
          ['Singles', 'The player who sat out Doubles 2.', ['P2', 'P1']]
        ]} />
        <div className="s26-three">
          <article className="card"><h3>👤 Singles</h3><p>One set to 8 games. Tiebreak at 7–7, so 8–7 is the longest score.</p></article>
          <article className="card"><h3>👥 Doubles</h3><p>Best of three short sets to 4, with a 7-point tiebreak at 3–3. Split sets go to a 10-point tiebreak. Captains may agree before the match to play a full short set instead.</p></article>
          <article className="card"><h3>⚡ Every court</h3><p>No deuces: the next point wins at 40–40. A deciding tiebreak counts as no games.</p></article>
        </div>
        <p className="notice">From week 2, missing your weekly match costs a 1-set penalty.</p>
      </Section>
      <Section id="eligibility" icon="✅" title="Singles minimum" lead="Every player must play singles on at least 30% of the team’s match days, rounded down.">
        <div className="s26-minimum card">
          <b>2</b>
          <div>
            <h3>singles days for each player this season</h3>
            <p>30% of 8 match days is 2.4, rounded down.</p>
            <span className="s26-dots" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} className={i < 2 ? 'on' : undefined} />)}</span>
          </div>
        </div>
        <p className="notice">A team that misses the minimum does not qualify, and the next team in its group moves up.</p>
      </Section>
      <Section id="brackets" icon="🏆" title="Playoffs" lead="The top six in each group qualify, in two tiers with their own champion.">
        {TIERS.map(([id, name, first]) => <Bracket key={id} name={name} first={first} />)}
        <p><Link to="/league">See the league standings</Link></p>
      </Section>
      <Section id="playoff-match" icon="🔥" title="Playoff match" lead="First team to win three courts advances, and play stops there. Teams share lineups before starting and play in this order.">
        <Order courts={[
          ['Doubles 1', 'Any two players.', ['P1 + P2']],
          ['Singles 1', 'The player who sat out Doubles 1.', ['P3']],
          ['Doubles 2', 'The Singles 1 player with either Doubles 1 player.', ['P3 + P1', 'P3 + P2']],
          ['Singles 2', 'The player left out of Doubles 2.', ['P2', 'P1']],
          ['Doubles 3', 'Both singles players, in one 10-point tiebreak.', ['P3 + P2', 'P3 + P1']]
        ]} />
      </Section>
      <p className="small">Registering a team? <Link to="/rules/register">Read and agree to the registration rules</Link>.</p>
    </section>
  );
}
