// One playoff tier. Without state it shows places, with state real teams.
import React from "react";
import { courtsWon } from "../../core/results.js";
import { firstNames, teamId } from "../../core/teams.js";

export const nth = ["", "1st", "2nd", "3rd", "4th", "5th", "6th"];

function Seat({ state, slot, index, place, from }) {
  const team = state?.teams[slot][index];
  const result = state?.saved[slot];
  const won = result && teamId(result.win) === team;
  const group = team?.[0] || place?.[0];
  return (
    <div className={result ? (won ? "seat won" : "seat lost") : "seat"}>
      {group && <b className={"tag group-" + group}>{team || group}</b>}
      <span>
        {team ? firstNames(team) : place ? nth[place[1]] + " in Group " + place[0] : "Winner of " + from}
      </span>
      {team && place && !result && <small>{nth[place[1]]}</small>}
      {result && <b className="points">{courtsWon(result)[index]}</b>}
    </div>
  );
}
const Game = ({ name, state, slot, seats }) => (
  <div className="game" data-slot={slot}>
    <h4>{name}</h4>
    {seats.map((seat, i) => (
      <Seat key={i} state={state} slot={slot} index={i} {...seat} />
    ))}
  </div>
);
export default function Bracket({ tier, name, first, state }) {
  const champion = state?.saved[tier + "-f"]?.win;
  const game = (stage, title, ...seats) => (
    <Game name={title} state={state} slot={tier + "-" + stage} seats={seats} />
  );
  return (
    <article className={"bracket " + tier}>
      <header>
        <h3>{name}</h3>
        <p>
          {champion
            ? `🏆 Team ${teamId(champion)} wins ${name}! ${firstNames(teamId(champion))}`
            : `${nth[first]} to ${nth[first + 2]} in each group. ${nth[first]} skips to the semifinals.`}
        </p>
      </header>
      <div className="stages">
        <div>
          {game("m1", "Match 1", { place: ["A", first + 2] }, { place: ["B", first + 1] })}
          {game("m2", "Match 2", { place: ["A", first + 1] }, { place: ["B", first + 2] })}
        </div>
        <div>
          {game("s1", "Semifinal 1", { place: ["A", first] }, { from: "Match 1" })}
          {game("s2", "Semifinal 2", { place: ["B", first] }, { from: "Match 2" })}
        </div>
        <div>
          {game("f", "Final", { from: "Semifinal 1" }, { from: "Semifinal 2" })}
        </div>
      </div>
    </article>
  );
}
