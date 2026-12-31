import React, { useState } from "react";
import { calendar, currentRound, weekIndex } from "../../core/schedule.js";
import { groupTeams } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import Match from "../components/Match.jsx";
import { Choice, Empty, Loading, PageHead, Select, TeamLabel, teamOptions } from "../components/ui.jsx";
import { useMyTeam } from "../lib/myTeam.js";

const shows = { all: "All", open: "To play", done: "Played" };

export default function Schedule({ page }) {
  const season = useSeason();
  const mine = useMyTeam();
  const asked = new URLSearchParams(location.search).get("group");
  const [group, setGroup] = useState(
    page === "schedule-b" || asked === "B" ? "B" : asked === "A" ? "A" : mine?.[0] || "A",
  );
  const [team, setTeam] = useState("");
  const [show, setShow] = useState("all");
  const now = currentRound();
  const today = weekIndex();
  const weeks = calendar(group);
  const visible = (m) =>
    (!team || m.home === team || m.away === team) &&
    (show === "all" || (show === "done") === m.done);
  const matches = season?.matches.filter((m) => m.group === group && visible(m)) ?? [];
  const jump = (round) =>
    document.getElementById("round-" + round)?.scrollIntoView({ block: "start" });
  return (
    <main>
      <PageHead title="Schedule">
        Teams of three. Every match is two doubles and one singles, due by Sunday.
      </PageHead>
      <div className="filters">
        <Choice
          label="Group"
          options={{ A: "Group A", B: "Group B" }}
          value={group}
          onChange={(g) => {
            setGroup(g);
            setTeam("");
          }}
        />
        <Choice label="Show" options={shows} value={show} onChange={setShow} />
        <Select
          label="Team"
          id="teamFilter"
          empty="All teams"
          options={teamOptions(groupTeams(group))}
          value={team}
          onChange={setTeam}
        />
      </div>
      <nav className="rounds" aria-label="Jump to round">
        {weeks.filter((w) => w.round).map(({ round }) => (
          <button
            key={round}
            type="button"
            aria-label={"Round " + round}
            aria-current={round === now ? "true" : undefined}
            onClick={() => jump(round)}
          >
            {round}
          </button>
        ))}
      </nav>
      {!season ? (
        <Loading />
      ) : (
        weeks.map((week, i) => {
          if (!week.round)
            return (
              show === "all" && !team && (
                <p key={week.range} className="break">
                  <b>{week.range}</b> {week.label}
                </p>
              )
            );
          const list = matches.filter((m) => m.round === week.round);
          const bye = show !== "done" && (!team || team === week.bye);
          if (!list.length && !(bye && team)) return null;
          return (
            <section key={week.round} id={"round-" + week.round} className="round">
              <h2>
                Round {week.round}
                {week.round === now && (
                  <em>{i === today ? "This week" : today >= weeks.length ? "Last round" : "Next up"}</em>
                )}
                <small>{week.range}</small>
              </h2>
              <div className="match-grid">
                {list.map((m) => (
                  <Match key={m.id} match={m} mine={mine} />
                ))}
              </div>
              {bye && (
                <p className="bye">
                  <b>Bye</b> <TeamLabel id={week.bye} />
                </p>
              )}
            </section>
          );
        })
      )}
      {season && !matches.length && <Empty>No matches here. Try another filter.</Empty>}
    </main>
  );
}
