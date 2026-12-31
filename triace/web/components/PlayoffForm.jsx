// Enters one best-of-five playoff match. Later courts appear only while needed.
import React from "react";
import { courts, lineup, readPlayoff, savedSingles, stageName } from "../../core/playoffs.js";
import { setsText } from "../../core/scorecard.js";
import { names } from "../../core/teams.js";
import { savePlayoff, updatePlayoff } from "../api/playoffs.js";
import { useAction } from "../lib/useAction.js";
import { useDraft } from "../lib/useDraft.js";
import CourtInput, { blankSets, courtNames } from "./CourtInput.jsx";
import { Feedback, Select, Tag } from "./ui.jsx";

const hints = {
  D: "Short sets to 4. If split, add the 10-point tiebreak or full third set.",
  S: "One set to 8 games, 8–7 at most.",
  D3: "One tiebreak to 10, won by two.",
};
const setCount = (label) => (label === "D3" || label[0] === "S" ? 1 : 3);

const boxes = (label, line) =>
  blankSets(setCount(label)).map((blank, i) => {
    const set = line?.sets[i];
    if (!set) return blank;
    // A deciding tiebreak is typed as its points, such as 10-7.
    const { team1, team2 } = i === 2 && set.tieBreak ? set.tieBreak : set;
    return [String(team1), String(team2)];
  });

// original is the stored record when correcting a saved score.
export default function PlayoffForm({ slot, teams, warning, original, onSaved }) {
  const [{ singles, sets }, setDraft, clearDraft] = useDraft(
    !original && slot + ":" + teams.join(),
    () => ({
      singles: original ? savedSingles(original) : [["", ""], ["", ""]],
      sets: courts.map((c) => boxes(c, original?.lines.find((l) => l.label === c))),
    }),
  );
  const action = useAction();
  const chosen = singles.map(([a, b]) => a && b);
  const typed = sets.map(setsText);
  // Courts to show: everything up to the first one without a clear result.
  const { lines, wins } = readPlayoff(teams, singles, typed);
  const over = wins.indexOf(3);
  const shown = over >= 0 ? lines.length : Math.min(courts.length, Math.max(3, lines.length + 1));
  const scores = typed.map((s, i) => (i < shown ? s : ""));
  const { errs } = readPlayoff(teams, singles, scores);
  const ready = !errs.length;
  const pick = (i, n, name) =>
    setDraft((d) => ({
      ...d,
      singles: d.singles.map((pair, k) => {
        if (k !== i) return pair;
        const next = [...pair];
        next[n] = name;
        if (next[1 - n] === name) next[1 - n] = "";
        return next;
      }),
    }));
  return (
    <form
      className="score-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const send = () =>
          original
            ? updatePlayoff(slot, { singles, scores }, original)
            : savePlayoff({ slot, teams, singles, scores });
        if (!(await action.run(send))) return;
        clearDraft();
        onSaved(`${stageName(slot)}: ${teams[over]} won ${wins[over]}–${wins[1 - over]}.`);
      }}
    >
      {warning && <p className="notice">{warning}</p>}
      <h2>Who played singles</h2>
      <p>The doubles pairs follow from the rules.</p>
      <div className="two">
        {teams.map((id, i) => (
          <fieldset key={id} className="card">
            <legend>
              <Tag id={id} />
            </legend>
            {["Singles 1", "Singles 2"].map((label, n) => (
              <Select
                key={label}
                label={label}
                aria-label={id + " " + label}
                empty="Choose player"
                options={names(id)}
                value={singles[i][n]}
                onChange={(name) => pick(i, n, name)}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <h2>Games won</h2>
      <p>First to win three courts. Play stops there.</p>
      {courts.slice(0, shown).map((label, n) => (
        <CourtInput
          key={label}
          label={label}
          name={label === "S1" ? "Singles 1" : courtNames[label]}
          hint={hints[label] || hints[label[0]]}
          ids={teams}
          sides={teams.map((id, i) => (chosen[i] ? lineup(id, singles[i])[label] : null))}
          sets={sets[n]}
          onChange={(next) => setDraft((d) => ({ ...d, sets: d.sets.map((s, i) => (i === n ? next : s)) }))}
        />
      ))}
      {typed.some(Boolean) && !ready && (
        <ul className="problems">
          {errs.filter((e) => !e.startsWith("Enter the")).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="save-bar">
        <strong>
          {ready ? `${teams[over]} wins ${wins[over]}–${wins[1 - over]}` : "Enter courts until a team has won 3"}
        </strong>
        <button className="button" id="savePlayoff" disabled={!ready || action.busy}>
          {original ? "Save changes" : "Save playoff score"}
        </button>
        <Feedback action={action} />
      </div>
    </form>
  );
}
