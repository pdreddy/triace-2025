import React from "react";
import { calendar, currentRound, fixtures, weekIndex } from "../../core/schedule.js";
import { teamMatches } from "../../core/season.js";
import { groups, teamIds } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import Court from "../components/Court.jsx";
import Match, { Result } from "../components/Match.jsx";
import { Loading, Select, Tag, TeamPlayers, teamOptions } from "../components/ui.jsx";
import { followTeam, useMyTeam } from "../lib/myTeam.js";

const weeks = calendar("A");
// Where the season is today, in one line.
function moment(season) {
  const index = weekIndex();
  const week = weeks[index];
  const round = currentRound();
  if (season?.bracket.locked) return "The playoffs are on";
  if (index < 0) return "Round 1 starts on Monday, November 30";
  if (!week) return "The group stage has ended";
  if (!week.round)
    return `${week.label}, ${week.range}` + (index < 9 ? `. Round ${round} is next` : "");
  return `Round ${round} of 9, ${week.range}`;
}
function MyTeam({ season, id }) {
  const place = season.tables[id[0]].findIndex((r) => r.team === id);
  const row = season.tables[id[0]][place];
  const singles = season.singles.find((t) => t.id === id);
  const next = teamMatches(season.matches, id).find((m) => !m.done);
  return (
    <>
      <dl className="facts">
        <div>
          <dt>Place in Group {id[0]}</dt>
          <dd>{row.matches ? place + 1 : "–"}</dd>
        </div>
        <div>
          <dt>Won and lost</dt>
          <dd>{row.wins}–{row.losses}</dd>
        </div>
        <div>
          <dt>Singles days to go</dt>
          <dd>{singles.missing}</dd>
        </div>
      </dl>
      {next ? (
        <div className="next">
          <h3>Next match, due {weeks.find((w) => w.round === next.round).due}</h3>
          <Match match={next} />
        </div>
      ) : (
        <p>All group matches are played.</p>
      )}
    </>
  );
}
export default function Home() {
  const season = useSeason();
  const mine = useMyTeam();
  const round = currentRound();
  const week = weeks.find((w) => w.round === round);
  const played = season?.matches.filter((m) => m.done).length ?? 0;
  const latest = season
    ? season.latest.slice(0, 6)
    : [];
  return (
    <main className="home">
      <section className="hero">
        <Court />
        <div>
          <h1>TriAce Tennis</h1>
          <p>{moment(season)}</p>
          <div className="actions">
            <a className="button ball" href="scoring.html">
              Enter score
            </a>
            <a className="button line" href="schedule.html">
              Schedule
            </a>
          </div>
        </div>
      </section>
      {!season ? (
        <Loading />
      ) : (
        <>
          <section className="progress" aria-label="Season progress">
            <p>
              <b>{played}</b> of {fixtures.length} group matches played
            </p>
            <progress max={fixtures.length} value={played} />
          </section>
          <section className={mine ? "my-team chosen" : "my-team"}>
            <header>
              <div>
                <h2>{mine ? <><Tag id={mine} /> Team {mine}</> : "Follow your team"}</h2>
                {mine && <TeamPlayers id={mine} />}
              </div>
              <Select
                label={mine ? "Change team" : "Your team"}
                id="myTeam"
                empty="Choose team"
                options={teamOptions(teamIds)}
                value={mine ?? ""}
                onChange={followTeam}
              />
            </header>
            {mine ? (
              <MyTeam key={mine} season={season} id={mine} />
            ) : (
              <p>See your next match, place and singles days here. Saved on this device only.</p>
            )}
          </section>
          <section>
            <header className="section-head">
              <h2>
                Round {round} <small>{week.range}</small>
              </h2>
              <a href="schedule.html">Full schedule</a>
            </header>
            <div className="two">
              {groups.map((g) => (
                <div key={g} data-group={g}>
                  <h3 className={"group-" + g}>Group {g}</h3>
                  {season.matches
                    .filter((m) => m.group === g && m.round === round)
                    .map((m) => (
                      <Match key={m.id} match={m} mine={mine} />
                    ))}
                </div>
              ))}
            </div>
          </section>
          <section>
            <header className="section-head">
              <h2>Latest results</h2>
              <a href="history.html">All results</a>
            </header>
            <div className="match-grid">
              {latest.map((r) => (
                <Result
                  key={r.id}
                  result={r}
                  note={r.stage || "Round " + r.round}
                />
              ))}
            </div>
            {!latest.length && <p>No results yet. The first one shows up here.</p>}
          </section>
        </>
      )}
    </main>
  );
}
