import React, { useState } from "react";
import { groups } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import SinglesDays from "../components/SinglesDays.jsx";
import Table from "../components/Table.jsx";
import { Choice, Loading, PageHead } from "../components/ui.jsx";
import { useMyTeam } from "../lib/myTeam.js";

export default function Standings() {
  const season = useSeason();
  const mine = useMyTeam();
  const [view, setView] = useState(location.hash === "#singles-days" ? "singles" : "table");
  const [group, setGroup] = useState(mine?.[0] || "A");
  return (
    <main>
      <PageHead title="Standings">
        The top six in each group reach the playoffs.
      </PageHead>
      <div className="filters">
        <Choice
          label="View"
          options={{ table: "Table", singles: "Singles days" }}
          value={view}
          onChange={setView}
        />
        {view === "singles" && (
          <Choice
            label="Group"
            options={{ A: "Group A", B: "Group B" }}
            value={group}
            onChange={setGroup}
          />
        )}
      </div>
      {!season ? (
        <Loading />
      ) : view === "singles" ? (
        <>
          <p className="lead">
            Every player needs 2 singles days, or the team misses the playoffs
            and the next team moves up.
          </p>
          <SinglesDays teams={season.singles.filter((t) => t.id[0] === group)} mine={mine} />
        </>
      ) : (
        <>
          <div className="two">
            {groups.map((g) => (
              <Table key={g} group={g} rows={season.tables[g]} seeds={season.seeds[g]} mine={mine} />
            ))}
          </div>
          <p className="key">
            <span className="goat">GOAT places</span>
            <span className="aces">Rising Aces places</span>
          </p>
          <p className="lead">
            A 3–0 win is worth 3 points and a 2–1 win 1 point. The loser gets the
            same as a minus. Ties go to game difference (straight-set doubles add
            5), then singles games, then head to head.
          </p>
        </>
      )}
    </main>
  );
}
