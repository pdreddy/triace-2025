import React, { useEffect, useState } from "react";
import { groupTeams } from "../../core/teams.js";
import { useSeason } from "../api/season.js";
import { canEdit, useRole } from "../api/session.js";
import { updateTeam } from "../api/teams.js";
import { Players } from "../components/Match.jsx";
import { Choice, Feedback, Loading, PageHead } from "../components/ui.jsx";
import { followTeam, useMyTeam } from "../lib/myTeam.js";
import { useAction } from "../lib/useAction.js";

function Balls({ id, value, action }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  async function save() {
    const next = Math.min(100, Math.max(0, parseInt(text, 10) || 0));
    setText(String(next));
    if (next !== value && !(await action.run(() => updateTeam(id, { balls: next }), "Balls saved.")))
      setText(String(value));
  }
  return (
    <input
      inputMode="numeric"
      aria-label={"Balls collected by " + id}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 3))}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
    />
  );
}
function TeamCard({ id, data = {}, editable, mine }) {
  const action = useAction();
  const { balls = 0, fees = false } = data;
  return (
    <article className={mine ? "card team mine" : "card team"} data-team={id}>
      <Players id={id} />
      <dl>
        <div>
          <dt>Balls</dt>
          <dd data-field="balls">
            {editable ? <Balls id={id} value={balls} action={action} /> : balls}
          </dd>
        </div>
        <div>
          <dt>Fees</dt>
          <dd data-field="fees">
            {editable ? (
              <button
                type="button"
                className={fees ? "pill paid" : "pill"}
                aria-label={`Fees for ${id}: ${fees ? "paid" : "unpaid"}. Change`}
                disabled={action.busy}
                onClick={() => action.run(() => updateTeam(id, { fees: !fees }), "Fees saved.")}
              >
                {fees ? "Paid" : "Unpaid"}
              </button>
            ) : (
              <span className={fees ? "pill paid" : "pill"}>{fees ? "Paid" : "Unpaid"}</span>
            )}
          </dd>
        </div>
        <button
          type="button"
          className="follow"
          aria-pressed={mine}
          onClick={() => followTeam(mine ? null : id)}
        >
          {mine ? "Following" : "Follow"}
        </button>
      </dl>
      {editable && <Feedback action={action} />}
    </article>
  );
}
export default function Teams() {
  const season = useSeason();
  const role = useRole();
  const mine = useMyTeam();
  const [group, setGroup] = useState(mine?.[0] || "A");
  return (
    <main>
      <PageHead title="Teams">
        {role === "ADMIN"
          ? "You can update balls and fees for every team."
          : role
            ? `You can update balls and fees for ${role}.`
            : "Captains can sign in to update their own balls and fees."}
      </PageHead>
      <div className="filters">
        <Choice
          label="Group"
          options={{ A: "Group A", B: "Group B" }}
          value={group}
          onChange={setGroup}
        />
      </div>
      {!season ? (
        <Loading />
      ) : (
        <div className="team-grid">
          {groupTeams(group).map((id) => (
            <TeamCard
              key={id}
              id={id}
              data={season.teams[id]}
              editable={canEdit(role, id)}
              mine={id === mine}
            />
          ))}
        </div>
      )}
    </main>
  );
}
