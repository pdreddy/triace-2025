// Who still needs singles for the team to reach the playoffs.
import React from "react";
import { Tag } from "./ui.jsx";

const labels = {
  done: () => "Minimum met",
  open: (t) => t.missing + " to go",
  tight: (t) => t.missing + " to go, no spare matches",
  short: () => "Cannot reach the minimum",
};
export default function SinglesDays({ teams, mine }) {
  return (
    <div className="singles-days">
      {teams.map((t) => (
        <article key={t.id} data-team={t.id} className={["card", t.status, t.id === mine && "mine"].filter(Boolean).join(" ")}>
          <h3>
            <Tag id={t.id} />
            <span>{labels[t.status](t)}</span>
            <small>{t.left} {t.left === 1 ? "match" : "matches"} left</small>
          </h3>
          <ul>
            {Object.entries(t.days).map(([name, days]) => (
              <li key={name}>
                {name}
                <span className="dots" aria-hidden="true">
                  {Array.from({ length: t.needed }, (_, i) => (
                    <i key={i} className={i < days ? "on" : undefined} />
                  ))}
                </span>
                <b>{days} of {t.needed}</b>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
