import React, { useState } from "react";
import { removePlayoff } from "../../core/playoffs.js";
import { teamIds, teamId } from "../../core/teams.js";
import { deletePlayoff } from "../api/playoffs.js";
import { deleteResult } from "../api/results.js";
import { useSeason } from "../api/season.js";
import { useRole } from "../api/session.js";
import { Result } from "../components/Match.jsx";
import PlayoffForm from "../components/PlayoffForm.jsx";
import TextEntry from "../components/TextEntry.jsx";
import { Choice, Empty, Feedback, Loading, PageHead, Select, teamOptions } from "../components/ui.jsx";
import { useMyTeam } from "../lib/myTeam.js";
import { useAction } from "../lib/useAction.js";

const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

// Admin tools for one saved result.
function Manage({ result, season, onChanged }) {
  const [step, setStep] = useState("");
  const action = useAction();
  const { id, stage } = result;
  const original = season.raw[stage ? "playoffs" : "results"][id];
  let blocked = "";
  if (stage)
    try {
      removePlayoff(season.raw.playoffs, id);
    } catch (e) {
      blocked = e.message;
    }
  if (step === "edit")
    return (
      <>
        {stage ? (
          <PlayoffForm
            slot={id}
            teams={[result.t1, result.t2].map(teamId)}
            original={original}
            onSaved={() => onChanged("Score updated.")}
          />
        ) : (
          <TextEntry role="ADMIN" original={original} id={id} onSaved={(text) => onChanged(text)} />
        )}
        <button type="button" className="button quiet" onClick={() => setStep("")}>
          Cancel
        </button>
      </>
    );
  if (step === "delete")
    return (
      <div className="actions">
        <p>Delete this score for everyone? It cannot be undone.</p>
        <button
          type="button"
          className="button danger"
          disabled={action.busy}
          onClick={async () => {
            if (await action.run(() => (stage ? deletePlayoff(id) : deleteResult(id, original))))
              onChanged("Score deleted.");
          }}
        >
          Delete score
        </button>
        <button type="button" className="button quiet" onClick={() => setStep("")}>
          Keep it
        </button>
        <Feedback action={action} />
      </div>
    );
  return (
    <div className="actions">
      {result.lines?.length > 0 && (
        <button type="button" className="button quiet" onClick={() => setStep("edit")}>
          Edit
        </button>
      )}
      <button
        type="button"
        className="button quiet"
        disabled={!!blocked}
        onClick={() => setStep("delete")}
      >
        Delete
      </button>
      {blocked && <p>{blocked}</p>}
    </div>
  );
}
export default function Results() {
  const season = useSeason();
  const role = useRole();
  const mine = useMyTeam();
  const [team, setTeam] = useState("");
  const [group, setGroup] = useState("all");
  const [message, setMessage] = useState("");
  const list = season
    ? season.latest.filter((r) => {
          const ids = [teamId(r.t1), teamId(r.t2)];
          return (
            (!team || ids.includes(team)) &&
            (group === "all" || (group === "P" ? r.stage : !r.stage && ids[0][0] === group))
          );
        })
    : [];
  return (
    <main>
      <PageHead title="Results">Newest first. Open a match to see who played each court.</PageHead>
      <div className="filters">
        <Choice
          label="Matches"
          options={{ all: "All", A: "Group A", B: "Group B", P: "Playoffs" }}
          value={group}
          onChange={setGroup}
        />
        <Select
          label="Team"
          id="teamFilter"
          empty="All teams"
          options={teamOptions(teamIds)}
          value={team}
          onChange={setTeam}
        />
        {mine && !team && (
          <button type="button" className="button quiet" onClick={() => setTeam(mine)}>
            Only Team {mine}
          </button>
        )}
      </div>
      {message && (
        <p className="notice good" id="saved" role="status">
          {message}
        </p>
      )}
      {!season ? (
        <Loading />
      ) : !list.length ? (
        <Empty>No results here yet.</Empty>
      ) : (
        <div className="match-grid" id="results">
          {list.map((r) => (
            <Result
              key={r.id + (r.editedAt || "")}
              result={r}
              note={
                <>
                  {r.stage || "Round " + r.round}
                  <small>{r.ts ? day.format(r.ts) : ""}</small>
                </>
              }
            >
              {role === "ADMIN" && <Manage result={r} season={season} onChanged={setMessage} />}
            </Result>
          ))}
        </div>
      )}
    </main>
  );
}
