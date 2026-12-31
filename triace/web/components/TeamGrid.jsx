// Every team of a group against every other team.
import React from "react";
import { firstNames } from "../../core/teams.js";
import { Tag, TeamLabel } from "./ui.jsx";

function Cell({ row, cell }) {
  if (cell.self) return <td className="self" />;
  const { score, round, team } = cell;
  const versus = `Team ${row} against Team ${team}: `;
  if (!score)
    return <td aria-label={versus + "to play in round " + round}>R{round}</td>;
  return (
    <td className={score[0] > score[1] ? "won" : "lost"} aria-label={versus + score.join(" to ")}>
      {score.join("–")}
    </td>
  );
}
export default function TeamGrid({ rows, group, mine }) {
  return (
    <>
      <table className="team-matrix" id={"grid" + group}>
        <thead>
          <tr>
            <th scope="col">Team</th>
            {rows.map(({ team }) => (
              <th key={team} scope="col" title={firstNames(team)}>
                <Tag id={team} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ team, cells }) => (
            <tr key={team} className={team === mine ? "mine" : undefined}>
              <th scope="row">
                <TeamLabel id={team} />
              </th>
              {cells.map((cell) => (
                <Cell key={cell.team} row={team} cell={cell} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="matrix-key" aria-label={"Teams in Group " + group}>
        {rows.map(({ team }) => (
          <li key={team}>
            <TeamLabel id={team} />
          </li>
        ))}
      </ul>
    </>
  );
}
