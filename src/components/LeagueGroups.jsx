import { leagueGroups } from '../../functions/lib/leagueGroups.js';

const displayRating = hundredths => (hundredths / 100).toFixed(2);

export function LeagueGroups() {
  return leagueGroups.map(({ name, teams }) => {
    const total = teams.reduce((sum, [, rating]) => sum + rating, 0);
    return (
      <section key={name} className="round">
        <h2 className="round-title">{name}</h2>
        <div className="table-wrap">
          <table className="standings" aria-label={name}>
            <thead>
              <tr><th scope="col">Captain</th><th scope="col" className="num">Rating</th></tr>
            </thead>
            <tbody>
              {teams.map(([captain, rating]) => <tr key={captain}><td>{captain}</td><td className="num">{displayRating(rating)}</td></tr>)}
            </tbody>
            <tfoot>
              <tr><th scope="row">Group total</th><td className="num">{displayRating(total)}</td></tr>
              <tr><th scope="row">Average per team</th><td className="num">{displayRating(total / teams.length)}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>
    );
  });
}
