import React from "react";
import { tiers } from "../../core/playoffs.js";
import { groups } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import Bracket, { nth } from "../components/Bracket.jsx";
import { Loading, PageHead, TeamLabel } from "../components/ui.jsx";

function Qualifiers({ group, seeds }) {
  return (
    <section className="qualifiers">
      <h3 className={"group-" + group}>Group {group}</h3>
      {!seeds.teams.length && <p>No results yet.</p>}
      <ol>
        {seeds.teams.map((id, i) => (
          <li key={id}>
            <span>{nth[i + 1]}</span>
            <TeamLabel id={id} />
            <small>{i < 3 ? "GOAT" : "Rising Aces"}</small>
          </li>
        ))}
      </ol>
      {seeds.skipped.map((id) => (
        <p key={id} className="notice">
          {id} cannot reach the singles minimum, so the next team moves up.
        </p>
      ))}
    </section>
  );
}
export default function Playoffs() {
  const season = useSeason();
  if (!season)
    return (
      <main>
        <PageHead title="Playoffs" />
        <Loading />
      </main>
    );
  const { bracket, seeds } = season;
  const final = seeds.A.complete && seeds.B.complete;
  return (
    <main>
      <PageHead title="Playoffs">
        <span id="seedStatus">
          {bracket.locked
            ? "The playoffs have started, so places are locked."
            : final
              ? "All group matches are in. These are the final places."
              : "If the season ended today. Places change until every group match is in."}
        </span>
      </PageHead>
      {Object.entries(tiers).map(([tier, { name, first }]) => (
        <Bracket key={tier} tier={tier} name={name} first={first} state={bracket} />
      ))}
      <div className="actions">
        {(bracket.locked || final) && (
          <a className="button" href="scoring.html">
            Enter playoff score
          </a>
        )}
        <a className="button quiet" href="rules.html#playoff-match">
          Playoff match rules
        </a>
      </div>
      {!bracket.locked && (
        <>
          <h2>Who is in</h2>
          <div className="two">
            {groups.map((g) => (
              <Qualifiers key={g} group={g} seeds={seeds[g]} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
