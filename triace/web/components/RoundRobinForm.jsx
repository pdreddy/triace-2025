// Enters one round-robin match without typing names.
import React from "react";
import { roundRobinLineup } from "../../core/lineups.js";
import { courtsWon } from "../../core/results.js";
import { parseReport, setsText } from "../../core/scorecard.js";
import { names } from "../../core/teams.js";
import { saveResults } from "../api/results.js";
import { useAction } from "../lib/useAction.js";
import { useDraft } from "../lib/useDraft.js";
import CourtInput, { blankSets } from "./CourtInput.jsx";
import { Feedback, Select, Tag } from "./ui.jsx";

const courts = {
  D1: { sets: 3, hint: "Short sets to 4. If split, add the 10-point tiebreak or full third set." },
  D2: { sets: 3, hint: "Short sets to 4. If split, add the 10-point tiebreak or full third set." },
  S1: { sets: 1, hint: "One set to 8 games, 8–7 at most." },
};
export default function RoundRobinForm({ match, onSaved }) {
  const ids = [match.home, match.away];
  const [{ players, scores }, setDraft, clearDraft] = useDraft(match.id, () => ({
    players: [{}, {}],
    scores: Object.fromEntries(
      Object.entries(courts).map(([c, { sets }]) => [c, blankSets(sets)]),
    ),
  }));
  const action = useAction();
  const pick = (i, change) =>
    setDraft((d) => ({
      ...d,
      players: d.players.map((p, n) => (n === i ? { ...p, ...change } : p)),
    }));
  const lineups = players.map(({ single, partner }, i) =>
    single && partner ? roundRobinLineup(ids[i], single, partner) : null,
  );
  const waiting = ids.filter((_, i) => !lineups[i]);
  const text =
    !waiting.length &&
    [
      ids.join(" vs "),
      ...Object.keys(courts).map(
        (c) =>
          `${c}: ${lineups.map((l) => l[c].join("/")).join(" vs ")}: ` +
          (setsText(scores[c]) || "[score]"),
      ),
    ].join("\n");
  const report = text && parseReport(text);
  const ready = report && !report.errs.length;
  const won = ready && courtsWon({ lines: report.res });
  const winner = won && ids[won[0] > won[1] ? 0 : 1];
  const typed = (c) => scores[c].flat().some(Boolean);
  // Courts nobody has filled in yet are not mistakes.
  const problems = (report?.errs ?? []).filter(
    (e) => !Object.keys(courts).some((c) => e.startsWith(c + " ·") && !typed(c)),
  );
  const started = Object.keys(courts).some(typed);
  return (
    <form
      className="score-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!(await action.run(() => saveResults(text)))) return;
        clearDraft();
        onSaved(`${winner} won ${Math.max(...won)}–${Math.min(...won)}. Standings are updated.`);
      }}
    >
      <h2>Who played</h2>
      <p>Two choices per team set every court.</p>
      <div className="two">
        {ids.map((id, i) => {
          const { single = "", partner = "" } = players[i];
          return (
            <fieldset key={id} className="card">
              <legend>
                <Tag id={id} />
              </legend>
              <Select
                label="Played singles"
                aria-label={id + " played singles"}
                empty="Choose player"
                options={names(id)}
                value={single}
                onChange={(name) =>
                  pick(i, { single: name, ...(name === partner && { partner: "" }) })
                }
              />
              <Select
                label="Their Doubles 1 partner"
                aria-label={id + " doubles 1 partner"}
                empty="Choose player"
                options={names(id).filter((n) => n !== single)}
                value={partner}
                onChange={(name) => pick(i, { partner: name })}
              />
            </fieldset>
          );
        })}
      </div>
      <h2>Games won</h2>
      {Object.entries(courts).map(([label, { hint }]) => (
        <CourtInput
          key={label}
          label={label}
          hint={hint}
          ids={ids}
          sides={lineups.map((l) => l?.[label])}
          sets={scores[label]}
          onChange={(sets) => setDraft((d) => ({ ...d, scores: { ...d.scores, [label]: sets } }))}
        />
      ))}
      {started && !ready && (
        <ul className="problems">
          {waiting.length
            ? waiting.map((id) => <li key={id}>Choose both players for {id}.</li>)
            : problems.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      <div className="save-bar">
        <strong>{ready ? `${winner} wins ${Math.max(...won)}–${Math.min(...won)}` : "Fill in every court to save"}</strong>
        <button className="button" id="saveScore" disabled={!ready || action.busy}>
          Save score
        </button>
        <Feedback action={action} />
      </div>
    </form>
  );
}
