import { METRICS } from '@pprc/core/rankings.js';
import { Link } from 'react-router-dom';
import { VerifiedSeal, EmptyState } from '../../components/UI';
import { two, CLUBS } from './rankingModel.js';

function RankingResults({ rows, metric }) {
  return (
    <>
      <p className="small" role="status">
        {rows.length} {rows.length === 1 ? 'player' : 'players'} ranked by {METRICS[metric].toLowerCase()} rating.
      </p>
      <div className="table-wrap">
        <table className="standings rankings-table" data-testid="rankings">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col" className="num">
                {METRICS[metric]}
              </th>
              <th scope="col" className="num">
                Singles
              </th>
              <th scope="col" className="num">
                Doubles
              </th>
              <th scope="col" className="num">
                Courts
              </th>
              <th scope="col">Played in</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.rank <= 3 ? `podium p${p.rank}` : ''}>
                <td className="rank-cell">{p.rank}</td>
                <td>
                  <Link to={`/pprc/${p.id}`}>
                    <b>{p.name}</b>
                  </Link>
                  {p.verified && (
                    <span className="verified-name" title="PPRC verified">
                      <VerifiedSeal />
                    </span>
                  )}
                  <small className="rank-sub">
                    S {two(p.singles)} · D {two(p.doubles)} · {p.played} courts
                  </small>
                </td>
                <td className="num strong">{two(p.value)}</td>
                <td className="num">{two(p.singles)}</td>
                <td className="num">{two(p.doubles)}</td>
                <td className="num">{p.played}</td>
                <td>
                  {(p.clubs || []).map((c) => (
                    <span key={c} className={`pill game-${c}`}>
                      {CLUBS[c] || c}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <EmptyState icon="user" title="No players match." />}
    </>
  );
}

export { RankingResults };
