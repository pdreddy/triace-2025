import { useState } from 'react';
import { savedChoice, VIEW_KEY } from './configuration.js';
import { SectionTitle } from './SectionTitle.jsx';
import { Field, Message, TeamCard } from '../../components/UI';
import AdminTeams from '../../components/AdminTeams';
import { listedIn } from './configuration.js';
import { TeamEditForm } from '../../components/TeamTools';

export function RegistrationList({
  teams,
  loading,
  readError,
  busy,
  connected,
  liveTiers,
  data,
  captainOnly,
  setCaptainOnly,
  downloads,
  actions,
}) {
  const { exportCsv, exportBackup, exportText } = downloads;
  const { backupNow, resetLogin, withdraw, saveTeam } = actions;
  async function commitEdit(payload) {
    await saveTeam(payload);
    setEditing(null);
  }
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [reveal, setReveal] = useState(true);
  const [editing, setEditing] = useState(null);
  const [teamsView, setTeamsViewState] = useState(() => savedChoice(VIEW_KEY, ['table', 'cards'], 'table'));
  function setTeamsView(value) {
    setTeamsViewState(value);
    try {
      localStorage.setItem(VIEW_KEY, value);
    } catch {
      /* storage blocked */
    }
  }
  const q = query.toLowerCase().trim();
  const filtered = Object.values(teams).filter(
    (t) =>
      (filter === 'all' || listedIn(t).includes(filter)) &&
      (captainOnly
        ? [t.teamId, t.captain.firstName]
        : [t.teamId, t.captain.firstName, t.ace1.fullName, t.ace2.fullName]
      ).some((v) => v.toLowerCase().includes(q)),
  );
  const groups = [...liveTiers.map((t) => ({ id: t.id, name: t.name })), { id: 'unassigned', name: 'Unassigned' }];
  const live = data?.settings,
    total = Object.keys(teams).length;
  const masked = (live?.aceNameMaskingEnabled ?? true) && !reveal;
  return (
    <>
      <SectionTitle id="teams" num="03">
        Private registrations
      </SectionTitle>
      <div className="admin-tools pane pane-teams">
        <Field
          id="search"
          label="Search registrations"
          placeholder="Captain, Ace name, or registration ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="field">
          <label htmlFor="admin-tier-filter">Assigned tier</label>
          <select id="admin-tier-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All tiers</option>
            {groups.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <button className="secondary" disabled={loading || !!readError} onClick={exportCsv}>
          Export private CSV ↓
        </button>
        <button className="secondary" disabled={loading || !!readError} onClick={exportBackup}>
          Download full backup ↓
        </button>
        <button className="secondary" disabled={loading || !!readError} onClick={exportText}>
          Save as text file ↓
        </button>
        <button className="secondary" disabled={busy || !connected} onClick={backupNow}>
          Back up now (cloud)
        </button>
      </div>
      <label className="checkbox pane pane-teams">
        <input type="checkbox" checked={captainOnly} onChange={(e) => setCaptainOnly(e.target.checked)} />
        <span>Captain only: hide the other players (cards, search and export)</span>
      </label>
      <label className="checkbox pane pane-teams">
        <input
          type="checkbox"
          checked={reveal}
          disabled={captainOnly}
          onChange={(e) => setReveal(e.target.checked)}
        />
        <span>Reveal Ace names in admin cards</span>
      </label>
      <p className="small note pane pane-teams">
        {filtered.length} of {total} registrations. Exports include all registrations
        {captainOnly ? ' (captains only)' : ' and private names'}, regardless of the current filter.
      </p>
      <div className="view-switch pane pane-teams" role="group" aria-label="How to list the teams">
        <button
          type="button"
          className={teamsView === 'table' ? 'on' : ''}
          aria-pressed={teamsView === 'table'}
          onClick={() => setTeamsView('table')}
        >
          Table
        </button>
        <button
          type="button"
          className={teamsView === 'cards' ? 'on' : ''}
          aria-pressed={teamsView === 'cards'}
          onClick={() => setTeamsView('cards')}
        >
          Cards
        </button>
      </div>
      {loading && <Message>Loading private registrations…</Message>}
      {!loading && !filtered.length && <Message>No registrations match.</Message>}
      {teamsView === 'table' && filtered.length > 0 && (
        <AdminTeams
          teams={filtered}
          tiers={liveTiers}
          data={data}
          masked={masked}
          captainOnly={captainOnly}
          editing={editing}
          setEditing={setEditing}
          onSave={commitEdit}
          onResetLogin={resetLogin}
          onWithdraw={withdraw}
          busy={busy}
        />
      )}
      {teamsView === 'cards' &&
        groups.map((group) => {
          const list = filtered.filter((t) => listedIn(t).includes(group.id));
          if (!list.length) return null;
          return (
            <section className="tier-group pane pane-teams" key={group.id}>
              <div className="tier-head">
                <div>
                  <h2>{group.name}</h2>
                  <span>
                    {list.length} {list.length === 1 ? 'team' : 'teams'}
                  </span>
                </div>
              </div>
              <div className="team-list">
                {list.map((team) =>
                  editing === team.teamId ? (
                    <TeamEditForm
                      key={team.teamId}
                      registration={team}
                      tierConfig={data?.tierConfig}
                      onSave={commitEdit}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div className="team-admin" key={team.teamId}>
                      <TeamCard
                        team={team}
                        tierName={group.name}
                        tierId={group.id}
                        privateView
                        masked={masked}
                        captainOnly={captainOnly}
                      />
                      {data?.tiers?.[group.id]?.waitlist?.[team.teamId] && (
                        <p className="small note waitlist-badge">
                          <span className="pill">Waitlist</span> #
                          {
                            Object.values(data.tiers[group.id].waitlist).filter(
                              (w) => w.registeredAt <= team.registeredAt,
                            ).length
                          }{' '}
                          in {group.name}. Not in the draw until a place opens.
                        </p>
                      )}
                      <div className="card-actions">
                        <button
                          type="button"
                          className="secondary small"
                          disabled={busy}
                          onClick={() => setEditing(team.teamId)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="secondary small"
                          disabled={busy}
                          onClick={() => resetLogin(team)}
                        >
                          Reset login
                        </button>
                        <button type="button" className="danger" disabled={busy} onClick={() => withdraw(team)}>
                          Withdraw
                        </button>
                      </div>
                    </div>
                  ),
                )}
              </div>
            </section>
          );
        })}
    </>
  );
}
