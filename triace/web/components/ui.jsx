// Small building blocks used on every page.
import React from "react";
import { firstNames, names } from "../../core/teams.js";
import { useProblem } from "../api/season.js";

const paths = {
  home: "M3 11 12 4l9 7M6 9.5V20h12V9.5",
  schedule: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  score: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  standings: "M5 20v-8M12 20V4M19 20v-5",
  playoffs: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 13v4M8 20h8",
  results: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  performance: "M3 17l6-6 4 4 8-9M15 6h6v6",
  teams: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3.5 5.5",
  rules: "M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14",
  more: "M4 7h16M4 12h16M4 17h16",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  share: "M4 20l1.2-4A8 8 0 1 1 8.2 19zM9 9c0 3.5 2.5 6 6 6M9 9l1.5-.5M15 15l.5-1.5",
  close: "M6 6l12 12M18 6 6 18",
};
export const signed = (n) => (n > 0 ? "+" + n : String(n).replace("-", "−"));
export const Icon = ({ name }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);
// Team id in its group color. Group A is hard court, Group B is clay.
export const Tag = ({ id }) => <b className={"tag group-" + id[0]}>{id}</b>;
// A team in lists and tables: its id and all three players.
export const TeamLabel = ({ id }) => (
  <span className="team-label">
    <Tag id={id} />
    <span>{firstNames(id)}</span>
  </span>
);
// The three players by full name, captain first.
export const TeamPlayers = ({ id }) => (
  <span className="team-players">
    {names(id).map((name) => (
      <span key={name}>{name}</span>
    ))}
  </span>
);
export const teamOptions = (ids) =>
  ids.map((id) => [id, `Team ${id}: ${firstNames(id)}`]);
export const PageHead = ({ title, children }) => (
  <header className="page-head">
    <h1>{title}</h1>
    {children && <p>{children}</p>}
  </header>
);
// Buttons where one choice is always on.
export const Choice = ({ label, options, value, onChange }) => (
  <div className="choice" role="group" aria-label={label}>
    {Object.entries(options).map(([key, text]) => (
      <button
        type="button"
        key={key}
        aria-pressed={key === value}
        onClick={() => onChange(key)}
      >
        {text}
      </button>
    ))}
  </div>
);
export const Select = ({ label, options, empty, value, onChange, ...rest }) => (
  <label className="field">
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map((o) => {
        const [key, text] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={key} value={key}>
            {text}
          </option>
        );
      })}
    </select>
  </label>
);
export const Feedback = ({ action }) => (
  <p className={action.error ? "feedback error" : "feedback"} role="status">
    {action.busy ? "Saving…" : action.error || action.done}
  </p>
);
export const Empty = ({ children }) => <p className="empty">{children}</p>;
// Shown until the first read arrives.
export function Loading() {
  const problem = useProblem();
  return (
    <p className="empty" role="status">
      {problem ? "Scores could not be loaded. Trying again…" : "Loading scores…"}
      {problem && <small id="loadProblem">{problem}</small>}
    </p>
  );
}
