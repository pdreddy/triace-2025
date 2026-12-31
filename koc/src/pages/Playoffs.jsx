import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import TeamLogo from '../components/TeamLogo';
import { resolveBracket } from '../utils/playoffs';
import { isApprovedMatch } from '../utils/matchStatus';

function fixtureStatusLabel(fixture, matches) {
  if (!fixture) return null;
  const scored = (matches || []).some(m => isApprovedMatch(m) && String(m.scheduleId || m.matchScheduleId || '') === String(fixture.id));
  return scored ? 'Completed' : 'Scheduled';
}

function SlotCard({ label, teamA, teamB, aTag, bTag, winnerId, fixture, matches, testid }) {
  const hasTeams = !!(teamA && teamB);
  const status = fixtureStatusLabel(fixture, matches);
  return (
    <div className="card playoff-slot" data-testid={testid}>
      <div className="playoff-slot-head">
        <span className="playoff-slot-label">{label}</span>
        {status && <span className={`tag ${status === 'Completed' ? 'win' : 'tie'}`}>{status}</span>}
      </div>
      <div className={`playoff-slot-team${winnerId && teamA && winnerId === teamA.id ? ' winner' : ''}`}>
        {aTag && <span className="playoff-seed-tag">{aTag}</span>}
        {teamA ? <TeamLogo team={teamA} size={26} /> : null}
        <strong>{teamA ? teamA.name : 'TBD'}</strong>
      </div>
      <div className="playoff-slot-vs">vs</div>
      <div className={`playoff-slot-team${winnerId && teamB && winnerId === teamB.id ? ' winner' : ''}`}>
        {bTag && <span className="playoff-seed-tag">{bTag}</span>}
        {teamB ? <TeamLogo team={teamB} size={26} /> : null}
        <strong>{teamB ? teamB.name : 'TBD'}</strong>
      </div>
      {fixture && hasTeams && (
        <div className="playoff-slot-actions">
          <Link className="btn small ghost" to={`/schedule`} data-testid={`${testid}-schedule-link`}>View in schedule</Link>
          <Link className="btn small" to={`/score?scheduleId=${fixture.id}`} data-testid={`${testid}-score-link`}>Lineup / Score</Link>
        </div>
      )}
    </div>
  );
}

function SeedList({ label, rows }) {
  return (
    <div className="card playoff-seed-card" data-testid={`playoff-seeds-${label}`}>
      <div className="playoff-slot-head"><span className="playoff-slot-label">Group {label} · Top 4</span></div>
      <ol className="playoff-seed-list">
        {rows.map((r, i) => (
          <li key={r.id} data-testid={`playoff-seed-${label}${i + 1}`}>
            <span className="playoff-seed-rank">{label}{i + 1}</span>
            <TeamLogo team={{ abbreviation: r.abbr, name: r.team, logoUrl: r.logoUrl }} size={22} />
            <span>{r.team}</span>
            <span className="hint">{r.wins}-{r.losses}</span>
          </li>
        ))}
        {rows.length === 0 && <li className="muted">Standings not available yet.</li>}
      </ol>
    </div>
  );
}

export default function Playoffs({ teams, schedule, matches }) {
  const bracket = useMemo(() => resolveBracket({ teams, matches, schedule }), [teams, matches, schedule]);

  return (
    <main className="container playoffs-page court-mode" data-testid="playoffs-page">
      <div className="page-title">
        <h1>🏆 Playoffs</h1>
        <p><strong>Top 4 from both groups qualify.</strong> Quarterfinal crossovers pit each group's high seeds against the other group's lowest.</p>
      </div>

      <div className="groups-grid" style={{ marginBottom: '1rem' }}>
        <SeedList label="A" rows={bracket.top4A} />
        <SeedList label="B" rows={bracket.top4B} />
      </div>

      <section className="card" data-testid="playoffs-bracket-card">
        <div className="playoff-bracket-grid">
          <div>
            <h3 className="playoff-round-title">Quarterfinals — Top Half</h3>
            {bracket.qf.filter(q => q.half === 'top').map(q => (
              <SlotCard key={q.key} label={q.label} teamA={q.teamA} teamB={q.teamB} aTag={q.aSeedLabel} bTag={q.bSeedLabel} winnerId={q.winnerId} fixture={q.fixture} matches={matches} testid={`playoff-${q.key.toLowerCase()}`} />
            ))}
          </div>
          <div>
            <h3 className="playoff-round-title">Quarterfinals — Bottom Half</h3>
            {bracket.qf.filter(q => q.half === 'bottom').map(q => (
              <SlotCard key={q.key} label={q.label} teamA={q.teamA} teamB={q.teamB} aTag={q.aSeedLabel} bTag={q.bSeedLabel} winnerId={q.winnerId} fixture={q.fixture} matches={matches} testid={`playoff-${q.key.toLowerCase()}`} />
            ))}
          </div>
          <div>
            <h3 className="playoff-round-title">Semifinals</h3>
            {bracket.sf.map(s => (
              <SlotCard key={s.key} label={s.label} teamA={s.teamA} teamB={s.teamB} aTag={s.fromLabels[0]} bTag={s.fromLabels[1]} winnerId={s.winnerId} fixture={s.fixture} matches={matches} testid={`playoff-${s.key.toLowerCase()}`} />
            ))}
          </div>
          <div>
            <h3 className="playoff-round-title">Final</h3>
            <SlotCard label="Final" teamA={bracket.final.teamA} teamB={bracket.final.teamB} aTag={bracket.final.fromLabels[0]} bTag={bracket.final.fromLabels[1]} winnerId={bracket.final.winnerId} fixture={bracket.final.fixture} matches={matches} testid="playoff-final" />
            {bracket.final.winner && (
              <div className="success-box" data-testid="playoff-champion" style={{ marginTop: '.6rem' }}>
                🏆 Champion: <strong>{bracket.final.winner.name}</strong>
              </div>
            )}
          </div>
        </div>
      </section>

      <p className="hint center">Lineups and scores for playoff matches are submitted the same way as regular-season matches — via Schedule and Enter Score.</p>
    </main>
  );
}
