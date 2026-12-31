import { teamName } from '../../components/League';
import { Members, Form, signed } from './Members.jsx';

// Season 1's published table: matches, wins, losses, game and singles difference, points.
function PublishedTable({ rows, teams }) {
  return (
    <div className="table-wrap">
      <table className="standings league-table published">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Team</th>
            <th scope="col" className="num">
              M
            </th>
            <th scope="col" className="num">
              W
            </th>
            <th scope="col" className="num">
              L
            </th>
            <th scope="col" className="num">
              <span className="long">Game +/-</span>
              <span className="short">Gm</span>
            </th>
            <th scope="col" className="num">
              <span className="long">Singles +/-</span>
              <span className="short">Sg</span>
            </th>
            <th scope="col" className="num">
              Pts
            </th>
            <th scope="col" className="form-col">
              Form
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.teamId} className={i < 3 ? 'qualify' : ''}>
              <td className="rank-cell">{i + 1}</td>
              <td>
                <b>{teamName(teams.get(row.teamId))}</b>
                <Members team={teams.get(row.teamId)} />
                <span className="form-inline">
                  <Form results={row.form} />
                </span>
              </td>
              <td className="num">{row.m}</td>
              <td className="num">{row.w}</td>
              <td className="num">{row.l}</td>
              <td className="num">{signed(row.game)}</td>
              <td className="num">{signed(row.singles)}</td>
              <td className="num strong">{row.pts}</td>
              <td className="form-col">
                <Form results={row.form} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-note">
        Top 3 teams advance · ranking: match points, game difference (+ doubles bonus), singles game difference,
        head-to-head.
      </p>
    </div>
  );
}

export { PublishedTable };
