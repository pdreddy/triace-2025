import React, { useMemo, useState } from 'react';
import { approvedMatches } from '../utils/matchStatus';
import { matchTeamNames, matchWinnerId } from '../utils/matchTeams';
import TeamLogo from '../components/TeamLogo';
import { WhatsAppShareButton } from '../components/WhatsAppIcon';

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function teamPairKey(a, b) {
  return [a, b].filter(Boolean).sort().join('|');
}

// WhatsApp Web's wa.me share link mangles emoji into replacement characters
// (□) on long messages — confirmed broken even after actually sending, not
// just a paste artifact. Team names in the DB carry decorative emoji (e.g.
// "Chill Super Kings 👑❄️"), so the share text needs a plain-text-only path
// separate from the on-page display, which keeps the emoji fine.
export function stripEmoji(str) {
  return String(str || '')
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Same fixture<->match matching Schedule.js uses: prefer the stored scheduleId
// link, fall back to matching the fixture's team pair against the match's
// resolved teams (covers legacy records saved without a scheduleId).
export function buildFixtureRows(schedule, matches, teams) {
  const fixtures = Object.values(schedule || {}).filter(item => item?.type !== 'buffer' && item?.team1Id && item?.team2Id);
  const approved = approvedMatches(matches);
  const byScheduleId = {};
  const byPair = {};
  approved.forEach(match => {
    const scheduleId = match.scheduleId || match.matchScheduleId;
    if (scheduleId && !byScheduleId[scheduleId]) byScheduleId[scheduleId] = match;
    const names = matchTeamNames(match, teams);
    const pair = teamPairKey(names.team1Id, names.team2Id);
    if (pair && !byPair[pair]) byPair[pair] = match;
  });
  return fixtures.map(fixture => {
    const match = byScheduleId[fixture.id] || byPair[teamPairKey(fixture.team1Id, fixture.team2Id)] || null;
    const completed = fixture.status === 'completed' || !!match;
    return { fixture, match, completed };
  }).sort((a, b) => (Number(a.fixture.round) - Number(b.fixture.round)) || String(a.fixture.date).localeCompare(String(b.fixture.date)));
}

export function groupRowsByRound(rows) {
  const map = {};
  rows.forEach(row => {
    const key = `${row.fixture.round}-${row.fixture.date}`;
    if (!map[key]) map[key] = { round: row.fixture.round, date: row.fixture.date, rows: [] };
    map[key].rows.push(row);
  });
  return Object.values(map).sort((a, b) => (Number(a.round) - Number(b.round)) || String(a.date).localeCompare(String(b.date)));
}

// Groups by round NUMBER only (merging the date-split groups groupRowsByRound
// produces, e.g. "Week 3" Thu/Sat/Sun/Wed fixtures) so each week appears once
// in the share text — a fully-done week collapses to one line, a week with
// pending matches lists just the pending team-vs-team pairs.
function groupRowsByWeekNumber(rows) {
  const map = {};
  rows.forEach(row => {
    const key = row.fixture.round;
    if (!map[key]) map[key] = { round: row.fixture.round, rows: [] };
    map[key].rows.push(row);
  });
  return Object.values(map).sort((a, b) => Number(a.round) - Number(b.round));
}

export function buildShareText(rows, teams, completedCount, pendingCount, groupCounts) {
  const groupLine = groupCounts.filter(g => g.total > 0).map(g => `Group ${g.group}: ${g.done}/${g.total}`).join(' · ');
  const weeks = groupRowsByWeekNumber(rows);
  const weekBlocks = weeks.map(week => {
    const header = `*Week ${week.round}*`;
    const pending = week.rows.filter(row => !row.completed);
    if (pending.length === 0) return `${header}: Completed`;
    const pendingLines = pending.map(row => {
      const t1 = teams[row.fixture.team1Id];
      const t2 = teams[row.fixture.team2Id];
      return `Pending: ${stripEmoji(t1?.name) || '?'} vs ${stripEmoji(t2?.name) || '?'}`;
    }).join('\n');
    return `${header}: ${week.rows.length - pending.length}/${week.rows.length} completed\n${pendingLines}`;
  }).join('\n\n');
  return `*KOC Tournament Summary*\n${completedCount}/${completedCount + pendingCount} matches completed - ${pendingCount} pending\n${groupLine ? `${groupLine}\n` : ''}\n${weekBlocks}\n\n_Full schedule in the KOC App._`;
}

function FixtureRow({ row, teams }) {
  const { fixture, match, completed } = row;
  const t1 = teams[fixture.team1Id];
  const t2 = teams[fixture.team2Id];
  const names = match ? matchTeamNames(match, teams) : null;
  const winnerId = match ? matchWinnerId(match, teams) : null;
  return (
    <div className={`summary-fixture-row${completed ? ' completed' : ''}`} data-testid={`summary-fixture-${fixture.id}`}>
      <div className="summary-fixture-teams">
        <span className={winnerId && winnerId === names?.team1Id ? 'winner' : ''}><TeamLogo team={t1} size={26} /> {t1?.name || '?'}</span>
        <em>vs</em>
        <span className={winnerId && winnerId === names?.team2Id ? 'winner' : ''}>{t2?.name || '?'} <TeamLogo team={t2} size={26} /></span>
      </div>
      <div className="summary-fixture-meta">
        <span className={`tag ${completed ? 'win' : 'tie'}`}>{completed ? 'Completed' : 'Pending'}</span>
        <span>Group {fixture.group || '—'}</span>
        {completed && match ? <strong>{match.g1}-{match.g2} · {match.s1}-{match.s2} sets</strong> : <span>{formatDate(fixture.date)} · {fixture.time || 'TBD'}</span>}
      </div>
    </div>
  );
}

export default function TournamentSummary({ teams, schedule, matches = [] }) {
  const [tab, setTab] = useState('pending');

  const rows = useMemo(() => buildFixtureRows(schedule, matches, teams), [schedule, matches, teams]);
  const rounds = useMemo(() => groupRowsByRound(rows), [rows]);
  const completedCount = rows.filter(r => r.completed).length;
  const pendingCount = rows.length - completedCount;
  const groupCounts = useMemo(() => ['A', 'B'].map(g => {
    const groupRows = rows.filter(r => (r.fixture.group || 'A') === g);
    return { group: g, total: groupRows.length, done: groupRows.filter(r => r.completed).length };
  }), [rows]);

  const waText = useMemo(() => buildShareText(rows, teams, completedCount, pendingCount, groupCounts), [rows, teams, completedCount, pendingCount, groupCounts]);
  const waHref = `https://wa.me/?text=${encodeURIComponent(waText)}`;

  if (rows.length === 0) {
    return (
      <main className="container court-mode" data-testid="tournament-summary-page">
        <div className="page-title"><h1>Tournament Summary</h1></div>
        <div className="card center muted" data-testid="tournament-summary-empty">No schedule yet.</div>
      </main>
    );
  }

  return (
    <main className="container court-mode" data-testid="tournament-summary-page">
      <section className="card summary-hero app-hero">
        <span className="schedule-v2-kicker">Share-ready recap</span>
        <h1>Tournament Summary</h1>
        <p>Pending and completed matches, schedule-wise — built to drop straight into the captains' WhatsApp group.</p>
        <div className="schedule-v2-hero-stats">
          <span>{rows.length} matches</span>
          <span>{completedCount} completed</span>
          <span>{pendingCount} pending</span>
          {groupCounts.filter(g => g.total > 0).map(g => <span key={g.group}>Group {g.group}: {g.done}/{g.total}</span>)}
        </div>
        <div style={{ marginTop: '.75rem' }}>
          <WhatsAppShareButton href={waHref} label="Share summary on WhatsApp" ariaLabel="Share tournament summary on WhatsApp" testId="summary-whatsapp-share" />
        </div>
      </section>

      <div className="tabs">
        <button className={`tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')} data-testid="summary-tab-pending">Pending ({pendingCount})</button>
        <button className={`tab ${tab === 'completed' ? 'active' : ''}`} onClick={() => setTab('completed')} data-testid="summary-tab-completed">Completed ({completedCount})</button>
        <button className={`tab ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')} data-testid="summary-tab-all">All</button>
      </div>

      {rounds.map(round => {
        const visible = round.rows.filter(row => tab === 'all' || (tab === 'pending' ? !row.completed : row.completed));
        if (visible.length === 0) return null;
        return (
          <div className="card" key={`${round.round}-${round.date}`} data-testid={`summary-round-${round.round}`}>
            <h2 style={{ marginBottom: '.5rem' }}>Week {round.round} · {formatDate(round.date)}</h2>
            <div className="summary-fixture-list">
              {visible.map(row => <FixtureRow key={row.fixture.id} row={row} teams={teams} />)}
            </div>
          </div>
        );
      })}
    </main>
  );
}
