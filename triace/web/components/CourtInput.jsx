// One court as a scoreboard: a row per team, a box per set.
import React from "react";

export const courtNames = {
  D1: "Doubles 1",
  D2: "Doubles 2",
  D3: "Doubles 3",
  S1: "Singles",
  S2: "Singles 2",
};
export const blankSets = (count) => Array.from({ length: count }, () => ["", ""]);
// Doubles needs its third box only after split sets.
const split = ([one, two]) =>
  one.concat(two).every((n) => n !== "") &&
  Number(one[0]) > Number(one[1]) !== Number(two[0]) > Number(two[1]);

export default function CourtInput({ label, name, hint, ids, sides, sets, onChange }) {
  const count = sets.length === 3 && !split(sets) ? 2 : sets.length;
  function type(set, team, text) {
    const next = sets.map((s) => [...s]);
    next[set][team] = text.replace(/\D/g, "").slice(0, 2);
    // A changed set can make the decider unnecessary.
    if (sets.length === 3 && set < 2 && !split(next)) next[2] = ["", ""];
    onChange(next);
  }
  return (
    <fieldset className="court-input">
      <legend>{name || courtNames[label]}</legend>
      <p>{hint}</p>
      {ids.map((id, team) => (
        <div key={id} className="court-row">
          <b className={"tag group-" + id[0]}>{id}</b>
          <span>{sides[team]?.join(" / ") || "Choose players above"}</span>
          {Array.from({ length: count }, (_, set) => (
            <input
              key={set}
              inputMode="numeric"
              aria-label={`${label} ${id} ${set === 2 ? "decider" : "set " + (set + 1)}`}
              value={sets[set][team]}
              onChange={(e) => type(set, team, e.target.value)}
            />
          ))}
        </div>
      ))}
    </fieldset>
  );
}
