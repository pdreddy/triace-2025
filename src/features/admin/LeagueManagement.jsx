import { SectionTitle } from './SectionTitle.jsx';
import { LeagueRulesCard, SeasonCard, ScheduleForm, PlayoffPlanner } from '../../components/AdminLeague';
import { FixtureCard, teamIndex } from '../../components/League';
import { Link } from 'react-router-dom';

function LeagueManagement({
  data,
  busy,
  connected,
  saveRules,
  renameSeason,
  archiveSeason,
  liveTiers,
  generateFixtures,
  review,
  saveSchedule,
  createPlayoffs,
}) {
  return (
    <>
      <SectionTitle id="league" num="05">
        League &amp; results
      </SectionTitle>
      <p className="small note pane pane-league">
        Every league rule is set here. Create each tier’s round-robin schedule once its teams are final, then map
        the playoffs. Captains submit scores from the League page; they count once you approve them. You can also
        enter or correct any result there.
      </p>
      <div className="league-admin pane pane-league">
        <LeagueRulesCard
          rules={data?.leagueRules}
          busy={busy || !connected || !data?.settings}
          unavailable={!!data?.unavailable?.includes('leagueRules')}
          onSave={saveRules}
        />
        {data?.season && (
          <SeasonCard
            season={data.season}
            seasons={data.seasons}
            busy={busy || !connected || !data?.settings}
            onRename={renameSeason}
            onArchive={archiveSeason}
          />
        )}
        {liveTiers.map((tier) => {
          const fixtures = Object.values(data?.fixtures?.[tier.id] || {}),
            teamCount = Object.keys(data?.tiers?.[tier.id]?.teams || {}).length;
          const pending = fixtures.filter((f) => f.status === 'submitted'),
            finals = fixtures.filter((f) => f.status === 'final').length;
          return (
            <section className="card" key={tier.id}>
              <div className="card-head">
                <h3>{tier.name}</h3>
                <div className="card-actions">
                  <button
                    className="secondary small"
                    type="button"
                    disabled={busy || teamCount < 2}
                    onClick={() => generateFixtures(tier)}
                  >
                    {fixtures.some((f) => !f.stage) ? 'Regenerate fixtures' : 'Generate fixtures'}
                  </button>
                </div>
              </div>
              <p className="small">
                {teamCount} teams · {fixtures.length} fixtures · {finals} final · {pending.length} awaiting
                approval{teamCount < 2 ? ' · needs at least 2 teams' : ''}
              </p>
              {pending.length > 0 && (
                <div className="fixture-list">
                  {pending.map((f) => (
                    <FixtureCard
                      key={f.id}
                      fixture={f}
                      teams={teamIndex(data)}
                      onReview={(approve) => review(tier.id, f.id, approve)}
                    />
                  ))}
                </div>
              )}
              {teamCount >= 2 && (
                <ScheduleForm
                  tier={tier}
                  schedule={data?.schedules?.[tier.id]}
                  busy={busy}
                  onSave={saveSchedule}
                />
              )}
              <PlayoffPlanner
                tier={tier}
                data={data}
                rules={data?.leagueRules}
                busy={busy}
                onCreate={(seeds, hasResults) => createPlayoffs(tier, seeds, hasResults)}
              />
            </section>
          );
        })}
        <Link className="secondary" to="/league">
          Open the League page ↗
        </Link>
      </div>
    </>
  );
}

export { LeagueManagement };
