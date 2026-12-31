import { useConfiguration } from '../features/admin/useConfiguration.js';
import { registrationDownloads } from '../features/admin/downloads.js';
import { leagueActions } from '../features/admin/leagueActions.js';
import { useTournament, useRegistrations } from '../hooks/useTournament';
import { useState } from 'react';
import { savedChoice, TAB_KEY, SECTIONS } from '../features/admin/configuration.js';
import { Message } from '../components/UI';
import { Navigate, Link } from 'react-router-dom';
import { orderedTiers } from '@traice/core/tournament.js';
import LoginCard from '../components/LoginCard';
import AdminOverview from '../components/AdminOverview';
import { ConfigurationForm } from '../features/admin/ConfigurationForm.jsx';
import EarlyBirdAdmin from '../components/EarlyBirdAdmin';
import { RegistrationList } from '../features/admin/RegistrationList.jsx';
import { SectionTitle } from '../features/admin/SectionTitle.jsx';
import AdminCalendar from '../components/AdminCalendar';
import { LeagueManagement } from '../features/admin/LeagueManagement.jsx';
import AdminPprc from '../components/AdminPprc';
import AdminUsers from '../components/AdminUsers';
import PlayerAccounts from '../components/PlayerAccounts';
import DatabasePanel from '../components/DatabasePanel';

export default function Admin() {
  const { data, user, service, connected } = useTournament();
  const { teams, loading, error: readError } = useRegistrations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [summary, setSummary] = useState(null);
  const [issued, setIssued] = useState(null);
  const [captainOnly, setCaptainOnlyState] = useState(
    () => savedChoice('traice.admin.captainOnly', ['1', '0'], '0') === '1',
  );
  const [tab, setTabState] = useState(() =>
    savedChoice(
      TAB_KEY,
      SECTIONS.map((x) => x.id),
      'overview',
    ),
  );
  const configuration = useConfiguration({ data, teams, service, action, setError, setMessage });
  const { dirty } = configuration;
  if (!user) return <Message>Checking administrator access…</Message>;
  if (!user.admin) return <Navigate to="/admin/login" replace />;
  async function action(fn) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const syncUtr = async (updates) => {
    let summary = null;
    await action(async () => {
      summary = await service.syncPprcUtr({ updates });
      setMessage(
        `PPRC updated: ${summary.updated} UTRs changed, ${summary.created} players added, ${summary.reRated} ratings moved.`,
      );
    });
    return summary;
  };
  const linkPprc = (links) =>
    action(async () => {
      const r = await service.linkPprc({ links });
      setMessage(`PPRC: ${r.linked} linked, ${r.unlinked} unlinked. Public tier lists are updated.`);
    });
  function setTab(id) {
    setTabState(id);
    try {
      localStorage.setItem(TAB_KEY, id);
    } catch {
      /* storage blocked */
    }
    window.scrollTo?.({ top: 0 });
  }
  function setCaptainOnly(value) {
    setCaptainOnlyState(value);
    try {
      localStorage.setItem('traice.admin.captainOnly', value ? '1' : '0');
    } catch {
      /* preference stays in memory */
    }
  }
  function recalculate() {
    return action(async () => {
      setSummary(await service.recalculate());
      setMessage('Tier recalculation completed.');
    });
  }
  const saveTeam = async (payload) => {
    await service.updateTeam(payload);
    setMessage('Team updated.');
  };
  function withdraw(team) {
    if (
      !window.confirm(
        `Withdraw ${team.captain.firstName}’s team? Its unplayed fixtures are removed and its results stop counting.`,
      )
    )
      return;
    return action(async () => {
      const r = await service.withdrawTeam({ teamId: team.teamId });
      setMessage(
        `${team.captain.firstName}’s team withdrawn${r.removedFixtures ? `; ${r.removedFixtures} unplayed fixtures removed` : ''}.${r.promoted?.length ? ` Moved up from the waitlist: ${r.promoted.map((p) => `${p.captainFirstName}’s team`).join(', ')}. Message them on WhatsApp.` : ''}`,
      );
    });
  }
  function resetLogin(team) {
    if (
      !window.confirm(
        `Reset the login for ${team.captain.firstName}’s team? A new password is created, the old one stops working, and the captain is signed out on every device.`,
      )
    )
      return;
    return action(async () => {
      const r = await service.resetCaptainLogin({ teamId: team.teamId });
      setIssued({
        teamId: team.teamId,
        label: `${team.captain.firstName}’s team`,
        login: { username: r.username, password: r.password },
      });
    });
  }
  function backupNow() {
    return action(async () => {
      const r = await service.backupNow();
      setMessage(`Backed up ${r.teams} team(s) to ${r.bucket}: ${r.json}`);
    });
  }
  const liveTiers = orderedTiers(data?.tierConfig || {});
  const downloads = registrationDownloads(teams, data, captainOnly);
  return (
    <section className="page admin" data-tab={tab}>
      <header className="page-head with-actions">
        <div>
          <p className="eyebrow">Tournament control</p>
          <h1>
            Your <em>dashboard.</em>
          </h1>
          <p>Configure the tournament, review private registrations, and keep the lineup current.</p>
        </div>
        <Link to="/tiers" className="secondary">
          View public lineup ↗
        </Link>
      </header>
      <div className="admin-tabs" role="tablist" aria-label="Dashboard sections">
        {SECTIONS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}>
            {x.short}
          </button>
        ))}
      </div>
      <div className="admin-save-bar pane pane-settings pane-tiers">
        <span>
          <i className={`dot ${dirty ? 'warn' : 'good'}`} aria-hidden="true" />
          {dirty ? 'Unsaved rule changes' : 'Rules are up to date'}
        </span>
        <button
          className="button small"
          type="submit"
          form="tournament-configuration"
          disabled={busy || !connected || !data || !dirty}
        >
          {busy ? 'Saving…' : 'Save rule changes ↗'}
        </button>
      </div>
      <Message error>{error || readError}</Message>
      <Message>{message}</Message>
      {issued && (
        <section className="card issued-login" aria-live="polite">
          <LoginCard login={issued.login} teamLabel={issued.label} title={`New login for ${issued.label}`} />
          <p className="small">
            Send this to the captain now. It is shown only once and is gone when you close it.
          </p>
          <button type="button" className="secondary small" onClick={() => setIssued(null)}>
            Done, I’ve sent it
          </button>
        </section>
      )}
      <div className="admin-layout">
        <div className="admin-body">
          <AdminOverview
            data={data}
            teams={teams}
            loading={loading}
            tiers={liveTiers}
            go={setTab}
            busy={busy || !connected}
            onExport={downloads.exportCsv}
            onBackup={backupNow}
          />
          <ConfigurationForm {...configuration} busy={busy} connected={connected} data={data} />
          <EarlyBirdAdmin
            service={service}
            saved={data?.earlyBird}
            unavailable={!!data?.unavailable?.includes('earlyBird')}
            disabled={busy || !connected || !data}
          />
          <section className="recalculate pane pane-tiers">
            <div>
              <h3>Keep every team in the right tier.</h3>
              <p>
                Rebuilds the public tier list from private registrations, removes old entries, and updates assigned
                tiers in one atomic operation. Teams outside all active ranges become unassigned.
              </p>
            </div>
            <button
              className="button"
              disabled={busy || dirty || !connected || !data?.settings}
              onClick={recalculate}
            >
              Recalculate Tiers ↻
            </button>
          </section>
          {dirty && (
            <p className="small note pane pane-tiers">
              Save or reload your configuration changes before recalculating.
            </p>
          )}
          {summary && (
            <div className="stats pane pane-tiers" role="status">
              {Object.entries(summary).map(([key, value]) => (
                <div key={key}>
                  <strong>{value}</strong>
                  <span>{key}</span>
                </div>
              ))}
            </div>
          )}
          <RegistrationList
            teams={teams}
            loading={loading}
            readError={readError}
            busy={busy}
            connected={connected}
            liveTiers={liveTiers}
            data={data}
            captainOnly={captainOnly}
            setCaptainOnly={setCaptainOnly}
            downloads={downloads}
            actions={{ backupNow, resetLogin, withdraw, saveTeam }}
          />
          <SectionTitle id="calendar" num="04">
            Dates &amp; schedule
          </SectionTitle>
          <AdminCalendar
            service={service}
            saved={data?.calendar}
            unavailable={!!data?.unavailable?.includes('calendar')}
            tiers={liveTiers.map((t) => ({
              id: t.id,
              name: t.name,
              teams: Object.keys(data?.tiers?.[t.id]?.teams || {}).length,
            }))}
            disabled={busy || !connected || !data?.settings}
          />
          <LeagueManagement
            data={data}
            busy={busy}
            connected={connected}
            liveTiers={liveTiers}
            {...leagueActions({ service, data, action, setMessage })}
          />
          <SectionTitle id="pprc" num="06">
            PPRC players
          </SectionTitle>
          <AdminPprc
            teams={teams}
            busy={busy || !connected}
            onLink={linkPprc}
            onSync={syncUtr}
            publicByDefault={data?.settings?.aceNameMaskingEnabled === false}
          />
          <SectionTitle id="admins" num="07">
            Administrators
          </SectionTitle>
          <AdminUsers service={service} disabled={busy || !connected || !data?.settings} />
          <PlayerAccounts service={service} disabled={busy || !connected || !data?.settings} />
        </div>
      </div>
      <div className="pane pane-settings">
        <DatabasePanel service={service} data={data} />
      </div>
    </section>
  );
}
