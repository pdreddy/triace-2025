import React from 'react';
import { Link } from 'react-router-dom';
import TeamLogo from '../components/TeamLogo';
import { computeGroupStandings } from '../utils/standings';

function GroupTable({ label, rows, qualifyTop }) {
  const leader = rows[0];
  return (
    <section className="card standings-card" data-testid={`standings-group-${label}`}>
      <div className="standings-card-head">
        <div>
          <span className="standings-kicker">Group {label}</span>
          <h2>{leader?.team || `Group ${label}`} <span className="muted">· {rows.length} teams</span></h2>
        </div>
        <span className="standings-qualifier">Top {qualifyTop} qualify</span>
      </div>
      <div className="table-wrap">
        <table className="std" data-testid={`standings-table-${label}`}>
          <thead>
            <tr>
              <th>#</th>
              <th>Team</th>
              <th title="Matches played">M</th>
              <th title="Team points">Pts</th>
              <th title="Sets won">Sets</th>
              <th title="Total games won">Games</th>
              <th title="Singles wins">Singles</th>
              <th title="Match record">Record</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan="8" className="center muted">No teams in this group</td></tr>}
            {rows.map((r, i) => (
              <tr key={r.id} className={i < qualifyTop ? 'q' : ''} data-testid={`standings-${label}-row-${r.abbr}`}>
                <td className="rank" data-label="#"><span>{i + 1}</span></td>
                <td className="standing-team-cell" data-label="Team">
                  <TeamLogo team={{ abbreviation: r.abbr, name: r.team, logoUrl: r.logoUrl }} size={24} />
                  <div className="standing-team-names">
                    <strong>{r.abbr}</strong>
                    <small>{r.team}</small>
                  </div>
                </td>
                <td data-label="M">{r.matches}</td>
                <td className="pts" data-label="Pts">{r.points}</td>
                <td data-label="Sets">
                  <strong>{r.setsFor}</strong>
                  <small className="standings-substat">{r.setDiff > 0 ? `+${r.setDiff}` : r.setDiff}</small>
                </td>
                <td data-label="Games">
                  <strong>{r.gamesFor}</strong>
                  <small className="standings-substat">{r.gameDiff > 0 ? `+${r.gameDiff}` : r.gameDiff}</small>
                </td>
                <td data-label="Singles">{r.singlesWins}</td>
                <td data-label="Record"><span className="record-pill">{r.wins}-{r.losses}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Standings({ teams, matches }) {
  const list = Object.values(teams || {});
  const groupA = list.filter(t => (t.group || 'A') === 'A').sort((a, b) => (a.gradient || 0) - (b.gradient || 0));
  const groupB = list.filter(t => t.group === 'B').sort((a, b) => (a.gradient || 0) - (b.gradient || 0));

  const rowsA = computeGroupStandings(groupA, matches, teams);
  const rowsB = computeGroupStandings(groupB, matches, teams);

  return (
    <main className="container standings-page court-mode" data-testid="standings-page">
      <div className="page-title">
        <h1>Standings</h1>
        <p>Two groups of 8 · Top 4 from each group qualify for the playoffs</p>
      </div>
      <p className="center"><Link className="btn small ghost" to="/playoffs" data-testid="standings-playoffs-link">🏆 View Playoff Bracket</Link></p>
      <section className="standings-summary" aria-label="Standings summary">
        <div className="standings-summary-card"><span>Groups</span><strong>2</strong><small>A & B brackets</small></div>
        <div className="standings-summary-card"><span>Teams</span><strong>{groupA.length + groupB.length}</strong><small>Competing teams</small></div>
        <div className="standings-summary-card"><span>Qualified</span><strong>4</strong><small>Top 4 each group</small></div>
      </section>
      <div className="groups-grid standings-grid">
        <GroupTable label="A" rows={rowsA} qualifyTop={4} />
        <GroupTable label="B" rows={rowsB} qualifyTop={4} />
      </div>
      <p className="hint center standings-sort-note">Sort: Team Points → Sets Won → Total Games Won → Singles Won → Head-to-Head</p>
    </main>
  );
}
