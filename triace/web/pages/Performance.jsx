import React, { useState } from "react";
import { playerStats, rankPlayers, teamGrid } from "../../core/performance.js";
import { groups, teamIds } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import PlayerTable from "../components/PlayerTable.jsx";
import TeamGrid from "../components/TeamGrid.jsx";
import { Choice, Empty, Loading, PageHead, Select, teamOptions } from "../components/ui.jsx";
import { useMyTeam } from "../lib/myTeam.js";

function Players({ season, mine }) {
  const [kind, setKind] = useState("all");
  const [team, setTeam] = useState("");
  if (!season.latest.length)
    return <Empty>Player records show up after the first score.</Empty>;
  const ranked = rankPlayers(playerStats(season.latest), kind);
  return (
    <>
      <div className="filters">
        <Choice
          label="Courts"
          options={{ all: "All", singles: "Singles", doubles: "Doubles" }}
          value={kind}
          onChange={setKind}
        />
        <Select
          label="Team"
          id="teamFilter"
          empty="All teams"
          options={teamOptions(teamIds)}
          value={team}
          onChange={setTeam}
        />
      </div>
      <PlayerTable rows={ranked.filter((r) => !team || r.team === team)} mine={mine} />
      <p className="lead">
        Ranked by courts won minus courts lost, then by game difference. Playoff
        matches count too. A deciding tiebreak counts as no games.
      </p>
    </>
  );
}
export default function Performance() {
  const season = useSeason();
  const mine = useMyTeam();
  const [view, setView] = useState(location.hash === "#teams" ? "teams" : "players");
  return (
    <main>
      <PageHead title="Performance">
        How every player and team is doing this season.
      </PageHead>
      <div className="filters">
        <Choice
          label="View"
          options={{ players: "Players", teams: "Team vs team" }}
          value={view}
          onChange={setView}
        />
      </div>
      {!season ? (
        <Loading />
      ) : view === "players" ? (
        <Players season={season} mine={mine} />
      ) : (
        <>
          <p className="lead">
            Read across: courts won by the team on the left, then by the team on
            top. R6 means the match is still to play in round 6.
          </p>
          <div className="matrices">
            {groups.map((g) => (
              <section key={g}>
                <h2 className={"group-" + g}>Group {g}</h2>
                <TeamGrid rows={teamGrid(season.matches, g)} group={g} mine={mine} />
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
