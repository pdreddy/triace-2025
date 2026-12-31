import React, { useState } from "react";
import { slots, stageName } from "../../core/playoffs.js";
import { useSeason } from "../api/season.js";
import { canEdit, useRole } from "../api/session.js";
import PlayoffForm from "../components/PlayoffForm.jsx";
import RoundRobinForm from "../components/RoundRobinForm.jsx";
import { ShareResult } from "../components/Share.jsx";
import SignIn from "../components/SignIn.jsx";
import TextEntry from "../components/TextEntry.jsx";
import { Choice, Empty, Loading, PageHead } from "../components/ui.jsx";

// Everything this person may enter right now.
function openMatches({ matches, bracket, seeds }, role) {
  const admin = role === "ADMIN";
  const started = bracket.locked || (seeds.A.complete && seeds.B.complete);
  return {
    started,
    robin: matches.filter((m) => !m.result && canEdit(role, m.home, m.away)),
    playoff: slots.filter((s) => {
      const teams = bracket.teams[s];
      return (
        !bracket.saved[s] && teams[0] && teams[1] &&
        canEdit(role, ...teams) && (admin || started)
      );
    }),
  };
}
function Entry({ season, role }) {
  const [chosen, setChosen] = useState(
    () => new URLSearchParams(location.search).get("match") || "",
  );
  // The address keeps the match, so a reload or a new sign-in returns to it.
  function choose(id) {
    setChosen(id);
    history.replaceState(null, "", location.pathname + (id ? "?match=" + id : ""));
  }
  const [mode, setMode] = useState("form");
  const [message, setMessage] = useState("");
  const [savedId, setSavedId] = useState(""); // Offered for sharing.
  const { robin, playoff, started } = openMatches(season, role);
  const fixture = robin.find((m) => m.id === chosen);
  const slot = playoff.includes(chosen) ? chosen : "";
  const taken =
    season.bracket.saved[chosen] || season.matches.some((m) => m.id === chosen && m.result);
  const teams = slot && season.bracket.teams[slot];
  const rounds = [...new Set(robin.map((m) => m.round))];
  // id is the saved fixture or playoff slot, if it was a single match.
  function saved(text, id) {
    choose("");
    setMessage(text);
    setSavedId(id);
    scrollTo(0, 0);
  }
  const justSaved =
    season.latest.find((r) => r.stage && r.id === savedId) ??
    season.matches.find((m) => m.id === savedId)?.result;
  const label = (m) => `Round ${m.round}: Team ${m.home} vs Team ${m.away}`;
  return (
    <>
      {message && (
        <div className="notice good saved">
          <p id="saved" role="status">
            {message} <a href="history.html">See results</a>
          </p>
          {justSaved && <ShareResult result={justSaved} round={justSaved.round} />}
        </div>
      )}
      {taken && !message && (
        <p className="notice" id="taken" role="status">
          This match already has a score. <a href="history.html">See results</a>
        </p>
      )}
      <Choice
        label="How to enter"
        options={{ form: "Fill in", text: role === "ADMIN" ? "Paste text (one or many)" : "Paste text" }}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setMessage("");
        }}
      />
      {mode === "text" ? (
        <TextEntry role={role} results={season.raw.results} onSaved={saved} />
      ) : !robin.length && !playoff.length ? (
        <Empty>
          {started
            ? "There is no match for you to enter now."
            : "All your round-robin scores are in. Playoff scores open when every group match is done."}
        </Empty>
      ) : (
        <>
          <label className="field">
            <span>Match</span>
            <select
              id="matchSelect"
              value={fixture || slot ? chosen : ""}
              onChange={(e) => {
                choose(e.target.value);
                setMessage("");
              }}
            >
              <option value="">Choose a match</option>
              {playoff.length > 0 && (
                <optgroup label="Playoffs">
                  {playoff.map((s) => (
                    <option key={s} value={s}>
                      {stageName(s)}: {season.bracket.teams[s].join(" vs ")}
                    </option>
                  ))}
                </optgroup>
              )}
              {rounds.map((round) => (
                <optgroup key={round} label={"Round " + round}>
                  {robin.filter((m) => m.round === round).map((m) => (
                    <option key={m.id} value={m.id}>
                      {label(m)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {fixture && <RoundRobinForm key={chosen} match={fixture} onSaved={(text) => saved(text, fixture.id)} />}
          {slot && (
            <PlayoffForm
              key={chosen + teams.join()}
              slot={slot}
              teams={teams}
              warning={
                !started &&
                "The round robin is not finished. Saving this score locks the current playoff places."
              }
              onSaved={(text) => saved(text, slot)}
            />
          )}
        </>
      )}
    </>
  );
}
export default function Score() {
  const role = useRole();
  const season = useSeason();
  return (
    <main className="narrow">
      <PageHead title="Enter score">
        {role === "ADMIN"
          ? "Signed in as admin. You can enter any match."
          : role && `Signed in as ${role}. You can enter your own team’s matches.`}
      </PageHead>
      {role === null ? (
        <div className="card">
          <SignIn note="Either captain can enter the score. Use your team password." />
        </div>
      ) : role === undefined || !season ? (
        <Loading />
      ) : (
        <Entry key={role} season={season} role={role} />
      )}
    </main>
  );
}
