// Players ranked by their courts.
import React from "react";
import { Tag, signed } from "./ui.jsx";

export default function PlayerTable({ rows, mine }) {
  return (
    <table id="players" className="player-table">
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Player</th>
          <th scope="col">Courts</th>
          <th scope="col">W–L</th>
          <th scope="col">Won</th>
          <th scope="col">Games</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.team + r.name} className={r.team === mine ? "mine" : undefined}>
            <td>{r.place ?? "–"}</td>
            <th scope="row">
              <span className="team-label">
                <Tag id={r.team} />
                <span>{r.name}</span>
              </span>
            </th>
            <td>{r.played}</td>
            <td>{r.won}–{r.lost}</td>
            <td>{r.percent === null ? "–" : r.percent + "%"}</td>
            <td>{signed(r.games)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
