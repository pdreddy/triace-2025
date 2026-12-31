// The courts of one saved or drafted match.
import React from "react";
import { courtScore } from "../../core/results.js";
import { teamId } from "../../core/teams.js";

export default function Courts({ match }) {
  const ids = [teamId(match.t1), teamId(match.t2)];
  const order = [1, 2];
  if (!match.lines?.length) return <p>No court details were saved.</p>;
  return (
    <ul className="courts">
      {match.lines.map((line) => (
        <li key={line.label}>
          <b>{line.label}</b>
          <div>
            {order.map((n) => (
              <span
                key={n}
                className={line.winnerTeamNum === n ? "won" : undefined}
              >
                <small>{ids[n - 1]}</small>
                {line.players?.["team" + n]?.join(" / ") || "?"}
              </span>
            ))}
          </div>
          <span className="sets">{courtScore(line)}</span>
        </li>
      ))}
    </ul>
  );
}
