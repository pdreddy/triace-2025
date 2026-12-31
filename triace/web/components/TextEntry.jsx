// Scorecards as text: paste new ones, or correct a saved one.
import React, { useState } from "react";
import {
  courtsWon, editOptions, previewBatch, scoreText,
} from "../../core/results.js";
import { findFixture } from "../../core/schedule.js";
import { saveResults, updateResult } from "../api/results.js";
import { useAction } from "../lib/useAction.js";
import Courts from "./Courts.jsx";
import { Feedback } from "./ui.jsx";

const example = `A2 vs A9
D1: Durga/Srinath vs Vikas/Vinod: 4-2,2-4,1-0(10-7)
D2: Satish/Srinath vs Sivaji/Vinod: 4-1,4-2
S1: Durga vs Vikas: 6-8`;

function Preview({ report }) {
  const { ids, errs, res, round, skipped } = report;
  const title = ids.join(" vs ") || "Check the first line";
  if (skipped) return <li>{title} · Already saved, so it is skipped</li>;
  const [a, b] = courtsWon({ lines: res });
  return (
    <li className={errs.length ? "bad" : undefined}>
      <b>
        {title}
        {round && " · Round " + round}
        {!errs.length && ` · ${ids[a > b ? 0 : 1]} wins ${Math.max(a, b)}–${Math.min(a, b)}`}
      </b>
      {errs.length > 0 && (
        <ul className="problems">
          {errs.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {res.length > 0 && (
        <Courts match={{ t1: "Team " + ids[0], t2: "Team " + ids[1], lines: res }} />
      )}
    </li>
  );
}
// original is the stored record when correcting a saved score.
export default function TextEntry({ role, results, original, id, onSaved }) {
  const [text, setText] = useState(() => (original ? scoreText(original) : ""));
  const action = useAction();
  const reports = original
    ? previewBatch(text, {}, editOptions(original))
    : previewBatch(text, results);
  const fresh = reports.filter((r) => !r.skipped);
  const admin = role === "ADMIN";
  const foreign = !admin && fresh.some((r) => r.ids.length && !r.ids.includes(role));
  const heading = original && scoreText(original).split("\n")[0];
  const moved = original && fresh.length === 1 && fresh[0].ids.join(" vs ") !== heading;
  const limit = original || !admin ? 1 : 72;
  const problem =
    fresh.length > limit
      ? limit === 1 ? "Enter one match at a time." : "Enter up to 72 matches."
      : foreign
        ? "You can enter scores for " + role + " only."
        : moved
          ? "Keep the first line as " + heading + "."
          : "";
  const ready = fresh.length > 0 && !problem && fresh.every((r) => !r.errs.length);
  async function save(e) {
    e.preventDefault();
    const send = () =>
      original
        ? updateResult(id, text, original)
        : saveResults(fresh.map((r) => r.block).join("\n\n"));
    if (!(await action.run(send))) return;
    if (!original) setText("");
    onSaved(
      original
        ? "Score updated."
        : `Saved ${fresh.length} ${fresh.length === 1 ? "match" : "matches"}.`,
      fresh.length === 1 ? findFixture(...fresh[0].ids)?.id : undefined,
    );
  }
  return (
    <form className="score-form" onSubmit={save}>
      <label className="field">
        <span>{original ? "Correct the scores or players" : admin ? "One or more scorecards" : "Scorecard"}</span>
        <textarea
          id="scoreText"
          rows={original ? 5 : 8}
          spellCheck="false"
          placeholder={example}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {!original && (
        <p>
          First names work when only one player on the team has them. A deciding
          tiebreak is written 1-0(10-7).
        </p>
      )}
      {reports.length > 0 && text.trim() && (
        <ul className="previews">
          {reports.map((r, i) => (
            <Preview key={i} report={r} />
          ))}
        </ul>
      )}
      {problem && <p className="feedback error">{problem}</p>}
      <div className="actions">
        <button className="button" id="saveText" disabled={!ready || action.busy}>
          {original ? "Save changes" : fresh.length > 1 ? `Save ${fresh.length} matches` : "Save score"}
        </button>
        <Feedback action={action} />
      </div>
    </form>
  );
}
