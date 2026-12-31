import React, { useEffect, useMemo, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { db } from '../firebase';
import { PATHS } from '../firebasePaths';
import { approvedMatches } from '../utils/matchStatus';
import { matchTeamNames, matchWinnerId } from '../utils/matchTeams';
import TeamLogo from '../components/TeamLogo';
import { useUserAccount } from '../contexts/UserAccountContext';
import { increasePrediction, changePredictionPick, isBettingLocked, subscribePredictionLeaderboard, subscribePredictions } from '../services/PredictionService';
import { placeBetCallable, callableErrorMessage } from '../services/FunctionsService';
import { lineupSlotsFor, lineupLabelsFor, buildDashboardLineupLines } from './home/captainHelpers';

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function weekdayShort(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase();
}

function formatPlayers(players = []) {
  return Array.isArray(players) && players.length > 0 ? players.join(' / ') : '—';
}

function lineupLabel(label = '') {
  const normalized = String(label || '').toLowerCase();
  // Playoff court templates are labeled "Singles 1/2/3" -- keep the digit so all
  // three don't collapse onto the same "S1" code (round robin's single "Singles"
  // court, and the bare "S1" code lineups are stored under, both default to 1).
  if (normalized.startsWith('single') || /^s\d/.test(normalized)) return `S${normalized.match(/\d/)?.[0] || '1'}`;
  if (normalized.includes('doubles 1') || normalized.startsWith('d1')) return 'D1';
  if (normalized.includes('doubles 2') || normalized.startsWith('d2')) return 'D2';
  return String(label || '');
}

function playerNames(players = []) {
  return Array.isArray(players) ? players.map(player => player?.name || player).filter(Boolean) : [];
}

function lineupFromSelected(submission, team, fixture) {
  if (!Array.isArray(submission?.selected)) return [];
  const slots = lineupSlotsFor(fixture);
  const names = submission.selected.map(index => team?.players?.[Number(index)]?.name);
  if (names.filter(Boolean).length < slots.length) return [];
  return buildDashboardLineupLines(names, slots);
}

function formatLineup(lineup = [], labels = ['S1', 'D1', 'D2']) {
  return labels.map(label => {
    const line = Array.isArray(lineup) ? lineup.find(row => lineupLabel(row?.label) === label) : null;
    return { label, players: playerNames(line?.players) };
  });
}

function mergeLineupSubmissions(base = {}, synced = {}) {
  const merged = { ...(base || {}) };
  Object.entries(synced || {}).forEach(([scheduleId, submissions]) => {
    if (!submissions) return;
    merged[scheduleId] = { ...(merged[scheduleId] || {}), ...(submissions || {}) };
  });
  return merged;
}

function lineupFromMatch(match, fixture, teamId, teams) {
  if (!match?.lines?.length) return [];
  const names = matchTeamNames(match, teams);
  const teamSide = teamId === names.team1Id || (!names.team1Id && teamId === fixture?.team1Id) ? 'team1'
    : teamId === names.team2Id || (!names.team2Id && teamId === fixture?.team2Id) ? 'team2'
      : teamId === fixture?.team1Id ? 'team1'
        : teamId === fixture?.team2Id ? 'team2'
          : '';
  if (!teamSide) return [];
  const allowedLabels = lineupLabelsFor(fixture);
  return (match.lines || []).map((line, idx) => ({
    label: lineupLabel(line.label || line.code || line.type || `Line ${idx + 1}`),
    players: playerNames(line.players?.[teamSide])
  })).filter(line => allowedLabels.includes(line.label) && line.players.length > 0);
}


function formatSetScore(set) {
  if (!set) return '';
  let score = `${set.team1}-${set.team2}`;
  if (set.tieBreak) score += `(${set.tieBreak.team1}-${set.tieBreak.team2})`;
  if (set.matchTieBreak) score += `(${set.matchTieBreak.team1}-${set.matchTieBreak.team2})`;
  return score;
}

function lineupForTeam(teamId, submissions, reveal, team, match, fixture, teams) {
  const submittedLineup = submissions?.[teamId]?.lineup;
  if (Array.isArray(submittedLineup) && submittedLineup.length > 0) return submittedLineup;
  const selectedLineup = lineupFromSelected(submissions?.[teamId], team, fixture);
  if (selectedLineup.length > 0) return selectedLineup;
  const revealedLineup = reveal?.lineups?.[teamId];
  if (Array.isArray(revealedLineup) && revealedLineup.length > 0) return revealedLineup;
  const matchLineup = lineupFromMatch(match, fixture, teamId, teams);
  if (matchLineup.length > 0) return matchLineup;
  return [];
}

function LineupPanel({ fixture, teams, submissions, reveal, match }) {
  const rowsByTeam = ['team1Id', 'team2Id'].map(key => {
    const teamId = fixture[key];
    const team = teams[teamId];
    const rows = formatLineup(lineupForTeam(teamId, submissions, reveal, team, match, fixture, teams), lineupLabelsFor(fixture));
    return { teamId, team, rows, hasPlayers: rows.some(row => row.players.length > 0) };
  });
  const hasAnyPlayers = rowsByTeam.some(row => row.hasPlayers);
  return (
    <div className="lineup-reveal schedule-lineup-panel" data-testid={`schedule-lineups-${fixture.id}`}>
      <h4>Revealed Lineups</h4>
      {!hasAnyPlayers && <p className="hint" style={{ margin: '.35rem 0 0' }}>Syncing revealed lineup details from the database…</p>}
      {rowsByTeam.map(({ teamId, team, rows }) => (
        <div key={teamId} className="schedule-lineup-team">
          <strong className="schedule-lineup-team-name">{team?.name || teamId}</strong>
          {rows.map(row => (
            <div key={row.label} className="schedule-lineup-row"><strong>{row.label}</strong><span>{formatPlayers(row.players)}</span></div>
          ))}
        </div>
      ))}
    </div>
  );
}

function ScorePanel({ match, teams }) {
  if (!match) return null;
  const names = matchTeamNames(match, teams);
  const winnerId = matchWinnerId(match, teams);
  const winnerName = winnerId === names.team1Id ? names.t1Name : (winnerId === names.team2Id ? names.t2Name : (match.win || 'Unknown'));
  return (
    <div className="lines schedule-score-panel" data-testid={`schedule-score-${match.scheduleId || match.matchScheduleId || match.id}`}>
      <strong className="schedule-score-summary">{winnerName} won · {match.g1}–{match.g2} games · {match.s1}–{match.s2} sets</strong>
      {(match.lines || []).map((line, idx) => (
        <div className="ln schedule-score-row" key={idx}>
          <strong>{line.label}</strong>
          <span className="schedule-score-players">{formatPlayers(line.players?.team1)} <em>vs</em> {formatPlayers(line.players?.team2)}</span>
          <span className="schedule-score-sets">{(line.sets || []).map(formatSetScore).join(', ')} · {line.g1}-{line.g2}</span>
        </div>
      ))}
    </div>
  );
}

function matchBelongsToFixture(match, fixture, teams) {
  if (!match || !fixture) return false;
  const savedScheduleId = match.scheduleId || match.matchScheduleId;
  // A match tagged with a scheduleId is claimed by that fixture and no other --
  // falling through to team-pair matching here would let a regular-season result
  // attach itself to an unrelated fixture between the same two teams (e.g. a
  // playoff rematch of two teams that already played in the round robin).
  if (savedScheduleId) return String(savedScheduleId) === String(fixture.id);
  const names = matchTeamNames(match, teams);
  const matchTeamIds = [names.team1Id, names.team2Id].filter(Boolean).sort().join('|');
  const fixtureTeamIds = [fixture.team1Id, fixture.team2Id].filter(Boolean).sort().join('|');
  return !!matchTeamIds && matchTeamIds === fixtureTeamIds;
}

function teamPairKey(team1Id, team2Id) {
  return [team1Id, team2Id].filter(Boolean).sort().join('|');
}

function hasLineupForTeam(teamId, submissions, reveal, team, match, fixture, teams) {
  const lineup = lineupForTeam(teamId, submissions, reveal, team, match, fixture, teams);
  return Array.isArray(lineup) && lineup.length > 0;
}

function MatchRow({ m, t1, t2, isCompleted, lineupReady, scoreReady, lineupOpen, scoreOpen, onToggleLineup, onToggleScore, submissions, reveal, match, teams, showPublicDetails, onBet }) {
  const groupClass = m.group === 'A' ? 'group-a' : m.group === 'B' ? 'group-b' : 'group-playoff';
  const statusLabel = isCompleted ? 'Completed' : (m.status === 'cancelled' ? 'Cancelled' : 'Upcoming');
  return (
    <article data-testid={`schedule-match-${m.id}`} className={`schedule-v2-match app-list-card ${groupClass}${isCompleted ? ' completed' : ''}`}>
      <div className="schedule-v2-match-time" aria-label={`${formatDate(m.date)} ${m.time || 'TBD'}`}>
        <span>{weekdayShort(m.date)}</span>
        <strong>{m.time || 'TBD'}</strong>
        {m.location && <small>📍 {m.location}</small>}
      </div>

      <div className="schedule-v2-match-main">
        <div className="schedule-v2-teams" aria-label={`${t1?.name || 'Team 1'} versus ${t2?.name || 'Team 2'}`}>
          <div className="schedule-v2-team">
            <TeamLogo team={t1} size={42} />
            <span><strong>{t1?.name || '?'}</strong><small>{t1?.abbreviation || '?'}</small></span>
          </div>
          <span className="schedule-v2-vs">VS</span>
          <div className="schedule-v2-team right">
            <span><strong>{t2?.name || '?'}</strong><small>{t2?.abbreviation || '?'}</small></span>
            <TeamLogo team={t2} size={42} />
          </div>
        </div>
        <div className="schedule-v2-match-meta">
          <span className={`schedule-v2-status ${isCompleted ? 'done' : ''}`}>{statusLabel}</span>
          <span>{m.group === 'PLAYOFF' ? (m.stageLabel || 'Playoffs') : `Group ${m.group || '—'}`}</span>
          <span>{formatDate(m.date)}</span>
        </div>
      </div>

      <div className="schedule-v2-actions">
        {!isCompleted && onBet && (
          <button type="button" className="schedule-v2-link-btn accent" onClick={() => onBet(m)} data-testid={`schedule-bet-${m.id}`}>
            🎯 Bet
          </button>
        )}
        {showPublicDetails && (
          <>
            <button type="button" className="schedule-v2-link-btn" disabled={!lineupReady} onClick={onToggleLineup} data-testid={`schedule-reveal-lineups-${m.id}`}>{lineupOpen ? 'Hide lineups' : 'Lineups'}</button>
            <button type="button" className="schedule-v2-link-btn" disabled={!scoreReady} onClick={onToggleScore} data-testid={`schedule-view-score-${m.id}`}>{scoreOpen ? 'Hide score' : 'Score'}</button>
          </>
        )}
      </div>

      {showPublicDetails && !lineupReady && <div className="schedule-v2-lock-note">Lineups unlock after both captains lock. Scores unlock after approval.</div>}
      {lineupOpen && <LineupPanel fixture={m} teams={teams} submissions={submissions} reveal={reveal} match={match} />}
      {scoreOpen && <ScorePanel match={match} teams={teams} />}
    </article>
  );
}

function WeeklyBettingPanel({ fixtures, teams, fixtureDetailsById, predictions, leaderboard, coins, isSignedIn, onPick, onConfirm, onIncrease, onSwitch, selectedFixtureId, selectedPick, stake, onStake, busy, toast }) {
  const weeklyFixtures = useMemo(() => {
    const open = fixtures
      .filter(fixture => fixture?.team1Id && fixture?.team2Id && !(fixtureDetailsById[fixture.id] || {}).scoreReady && fixture.status !== 'completed' && fixture.status !== 'cancelled')
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')));
    const today = todayIso();
    const next = open.find(fixture => String(fixture.date || '') >= today) || open[0];
    if (!next) return [];
    return open.filter(fixture => fixture.round === next.round || fixture.date === next.date);
  }, [fixtureDetailsById, fixtures]);

  const openPredictionByKey = useMemo(() => {
    const map = {};
    (predictions || []).filter(p => p.status === 'open').forEach(p => {
      if (p.scheduleId) map[p.scheduleId] = p;
      map[teamPairKey(p.t1Id, p.t2Id)] = p;
    });
    return map;
  }, [predictions]);

  if (!weeklyFixtures.length) return null;

  const selectedFixture = selectedPick ? weeklyFixtures.find(f => f.id === selectedFixtureId) : null;
  const selectedPickName = selectedFixture ? teams[selectedPick]?.name : '';

  return (
    <section id="weekly-betting" className="card schedule-betting" data-testid="schedule-weekly-betting">
      <div className="schedule-betting-head">
        <div>
          <span className="schedule-betting-kicker">Weekly match betting</span>
          <h2>Pick winners for this week</h2>
          <p>Use coins to predict scheduled match winners. Winning picks pay 2× when scores are approved.</p>
        </div>
        <div className="schedule-betting-wallet" aria-label={`${coins} coins available`}>🪙 {Number(coins || 0).toLocaleString()}</div>
      </div>
      {!isSignedIn && <div className="hint">Sign in as a player to place weekly match bets.</div>}
      {toast && <div className="success-box schedule-betting-toast" role="status">{toast}</div>}
      <div className="schedule-bet-grid">
        {weeklyFixtures.map(fixture => {
          const t1 = teams[fixture.team1Id];
          const t2 = teams[fixture.team2Id];
          const existingBet = openPredictionByKey[fixture.id] || openPredictionByKey[teamPairKey(fixture.team1Id, fixture.team2Id)];
          const existing = !!existingBet;
          const locked = existing && isBettingLocked(existingBet);
          const active = selectedFixtureId === fixture.id;
          return (
            <article className={`schedule-bet-card${active ? ' active' : ''}`} key={fixture.id} data-testid={`weekly-bet-card-${fixture.id}`}>
              <div className="schedule-bet-meta">
                <span>Week {fixture.round}</span>
                <strong>{formatDate(fixture.date)} · {fixture.time || 'TBD'}</strong>
              </div>
              <div className="schedule-bet-teams">
                <button type="button" disabled={!isSignedIn || existing || busy === 'predict'} className={selectedPick === fixture.team1Id && active ? 'picked' : ''} onClick={() => onPick(fixture, fixture.team1Id)} data-testid={`weekly-bet-${fixture.id}-${fixture.team1Id}`}>
                  <TeamLogo team={t1} size={28} /> <span>{t1?.name || 'Team 1'}</span>
                </button>
                <button type="button" disabled={!isSignedIn || existing || busy === 'predict'} className={selectedPick === fixture.team2Id && active ? 'picked' : ''} onClick={() => onPick(fixture, fixture.team2Id)} data-testid={`weekly-bet-${fixture.id}-${fixture.team2Id}`}>
                  <TeamLogo team={t2} size={28} /> <span>{t2?.name || 'Team 2'}</span>
                </button>
              </div>
              <div className="schedule-bet-footer">
                {!existing && <span className="hint">Stake {active ? Number(stake || 0) : 50} · win {active ? Number(stake || 0) * 2 : 100}</span>}
                {existing && (
                  <span className="schedule-bet-edit">
                    <span className="tag win">{existingBet.stake} on {existingBet.pickName}</span>
                    {locked
                      ? <span className="hint" data-testid={`weekly-bet-locked-${fixture.id}`}>🔒 Locked</span>
                      : <>
                          <button type="button" className="btn small" disabled={busy === 'predict'} onClick={() => onIncrease(existingBet)} data-testid={`weekly-bet-increase-${fixture.id}`}>Increase</button>
                          <button type="button" className="btn small ghost" disabled={busy === 'predict'} onClick={() => onSwitch(existingBet)} data-testid={`weekly-bet-switch-${fixture.id}`}>Switch</button>
                        </>}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <div className={`schedule-bet-slip${selectedFixture ? ' active' : ''}`}>
        <label>Stake coins <input className="input" type="number" min="10" step="10" value={stake} onChange={e => onStake(e.target.value)} data-testid="weekly-bet-stake" /></label>
        {selectedFixture
          ? <button
              type="button"
              className="btn primary"
              disabled={!isSignedIn || busy === 'predict' || Number(stake || 0) < 10 || Number(stake || 0) > Number(coins || 0)}
              onClick={() => onConfirm(selectedFixture, selectedPick)}
              data-testid="weekly-bet-confirm"
            >
              {busy === 'predict' ? 'Placing…' : `Confirm ${Number(stake || 0)} on ${selectedPickName} · win ${Number(stake || 0) * 2}`}
            </button>
          : <span className="hint">Choose a team above, then confirm your stake.</span>}
      </div>
      <div className="schedule-bet-leaderboard" data-testid="betting-leaderboard">
        <div className="schedule-bet-board-head"><strong>Betting leaderboard</strong><span>Everyone</span></div>
        {(leaderboard || []).slice(0, 5).length === 0 ? <p className="hint">No bets placed yet.</p> : (leaderboard || []).slice(0, 5).map((row, idx) => (
          <div className="schedule-bet-board-row" key={row.uid}>
            <span className="schedule-bet-rank">#{idx + 1}</span>
            <strong>{row.name}</strong>
            <span>{row.won}W · {row.open} open · 🪙 {row.payout}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Schedule({ teams, schedule, matches = [], lineupSubmissions = {}, revealedLineups = {} }) {
  const { account, masterUser, isSignedIn } = useUserAccount();
  const showPublicDetails = true; // reveal lineups + view score available to all roles
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterGroup, setFilterGroup] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [openLineups, setOpenLineups] = useState({});
  const [openScores, setOpenScores] = useState({});
  const [collapsedRounds, setCollapsedRounds] = useState({});
  const [predictions, setPredictions] = useState([]);
  const [betLeaderboard, setBetLeaderboard] = useState([]);
  const [betStake, setBetStake] = useState(50);
  const [selectedBet, setSelectedBet] = useState({ fixtureId: '', pickTeamId: '' });
  const [betBusy, setBetBusy] = useState('');
  const [betToast, setBetToast] = useState('');
  const [syncedLineupSubmissions, setSyncedLineupSubmissions] = useState({});

  const syncCandidateScheduleIds = useMemo(() => {
    return Object.values(schedule || {})
      .filter(item => item?.id && item?.type !== 'buffer')
      .filter(item => {
        const submissions = lineupSubmissions?.[item.id] || {};
        const teamIds = [item.team1Id, item.team2Id];
        const bothLocked = teamIds.every(teamId => {
          const sub = submissions?.[teamId] || {};
          return (sub.lockedAt || sub.revealedAt || sub.revealId) && !sub.unlockedAt;
        });
        const hasReveal = Object.values(revealedLineups || {}).some(row => row?.scheduleId === item.id);
        return bothLocked || hasReveal;
      })
      .map(item => item.id);
  }, [schedule, lineupSubmissions, revealedLineups]);

  useEffect(() => {
    if (!syncCandidateScheduleIds.length) {
      setSyncedLineupSubmissions({});
      return undefined;
    }
    setSyncedLineupSubmissions(prev => Object.fromEntries(Object.entries(prev || {}).filter(([scheduleId]) => syncCandidateScheduleIds.includes(scheduleId))));
    const unsubs = syncCandidateScheduleIds.map(scheduleId => onValue(ref(db, `${PATHS.lineupSubmissions}/${scheduleId}`), (snap) => {
      setSyncedLineupSubmissions(prev => ({ ...prev, [scheduleId]: snap.val() || null }));
    }, () => {
      setSyncedLineupSubmissions(prev => ({ ...prev, [scheduleId]: null }));
    }));
    return () => unsubs.forEach(unsub => unsub());
  }, [syncCandidateScheduleIds]);

  const visibleLineupSubmissions = useMemo(() => mergeLineupSubmissions(lineupSubmissions, syncedLineupSubmissions), [lineupSubmissions, syncedLineupSubmissions]);

  const uid = account?.uid;
  const coins = masterUser?.coins ?? 0;

  useEffect(() => {
    if (!uid) { setPredictions([]); return undefined; }
    return subscribePredictions(uid, setPredictions);
  }, [uid]);

  useEffect(() => subscribePredictionLeaderboard(setBetLeaderboard), []);

  // Settlement runs app-wide via <PredictionSettler /> (avoids double-award races).

  const flashBet = (message) => {
    setBetToast(message);
    setTimeout(() => setBetToast(''), 3200);
  };

  // Step 1: tapping a team only selects it (no coins spent yet). Toggling the
  // same team again clears the selection.
  const selectScheduleBet = (fixture, pickTeamId) => {
    if (!isSignedIn) return flashBet('Sign in as a player to place bets.');
    setSelectedBet((cur) =>
      cur.fixtureId === fixture.id && cur.pickTeamId === pickTeamId
        ? { fixtureId: '', pickTeamId: '' }
        : { fixtureId: fixture.id, pickTeamId });
  };

  // Step 2: explicit confirm commits the stake for the selected pick.
  const confirmScheduleBet = async (fixture, pickTeamId) => {
    if (!uid || !isSignedIn) return flashBet('Sign in as a player to place bets.');
    const stake = Number(betStake) || 0;
    if (stake < 10) return flashBet('Minimum stake is 10 coins.');
    if (coins < stake) return flashBet('Not enough coins for that stake.');
    setBetBusy('predict');
    try {
      // Server-authoritative: placeBet spends coins + records the bet atomically
      // (validates teams, lock time, one-open-bet-per-fixture, and balance).
      await placeBetCallable({
        scheduleId: fixture.id,
        pickTeamId,
        stake,
        ownerName: masterUser?.fullName || masterUser?.displayName || account?.email || 'KOC Player'
      });
      flashBet(`Bet placed — ${stake * 2} coins if you win!`);
      setSelectedBet({ fixtureId: '', pickTeamId: '' });
    } catch (e) {
      flashBet(callableErrorMessage(e, 'Could not place bet.'));
    } finally {
      setBetBusy('');
    }
  };

  // Edit an existing open bet before match time.
  const increaseScheduleBet = async (pred) => {
    if (!uid) return;
    const input = window.prompt(`Add coins to your ${pred.stake} stake on ${pred.pickName}? (before match time)`, '50');
    if (input == null) return;
    const add = Math.round(Number(input) || 0);
    if (add <= 0) return flashBet('Enter a positive amount.');
    if (coins < add) return flashBet('Not enough coins.');
    try { const s = await increasePrediction(uid, pred, add); flashBet(`Bet increased to ${s} — ${s * 2} to win!`); }
    catch (e) { flashBet(e?.message === 'INSUFFICIENT' ? 'Not enough coins.' : (e?.message || 'Could not increase bet.')); }
  };
  const switchScheduleBet = async (pred) => {
    if (!uid) return;
    const other = pred.pickTeamId === pred.t1Id ? pred.t2Id : pred.t1Id;
    try { const nm = await changePredictionPick(uid, pred, other); flashBet(`Pick changed to ${nm}.`); }
    catch (e) { flashBet(e?.message || 'Could not change pick.'); }
  };

  const scheduleItems = useMemo(() => Object.values(schedule || {}), [schedule]);
  const bufferItems = useMemo(() => scheduleItems.filter(item => item?.type === 'buffer'), [scheduleItems]);
  const matchList = useMemo(() => scheduleItems.filter(item => item?.type !== 'buffer'), [scheduleItems]);
  const approvedMatchList = useMemo(() => approvedMatches(matches), [matches]);
  const revealedByScheduleId = useMemo(() => {
    const map = {};
    Object.values(revealedLineups || {}).forEach(row => {
      if (row?.scheduleId) map[row.scheduleId] = row;
    });
    return map;
  }, [revealedLineups]);
  const approvedMatchByFixtureId = useMemo(() => {
    const byScheduleId = {};
    const byTeamPair = {};
    approvedMatchList.forEach(match => {
      const scheduleId = match.scheduleId || match.matchScheduleId;
      if (scheduleId) { if (!byScheduleId[scheduleId]) byScheduleId[scheduleId] = match; return; }
      // Only matches with no scheduleId at all (legacy/orphan data) are eligible
      // for the team-pair fallback below -- a match already tied to its own
      // fixture must never attach to a different one just because the same two
      // teams meet again later (e.g. a playoff rematch of two round-robin teams).
      const names = matchTeamNames(match, teams);
      const pair = teamPairKey(names.team1Id, names.team2Id);
      if (pair && !byTeamPair[pair]) byTeamPair[pair] = match;
    });
    return matchList.reduce((map, fixture) => {
      map[fixture.id] = byScheduleId[fixture.id] || byTeamPair[teamPairKey(fixture.team1Id, fixture.team2Id)] || null;
      return map;
    }, {});
  }, [approvedMatchList, matchList, teams]);
  const fixtureDetailsById = useMemo(() => {
    return matchList.reduce((map, fixture) => {
      const submissions = visibleLineupSubmissions?.[fixture.id] || {};
      const reveal = revealedByScheduleId[fixture.id];
      const teamIds = [fixture.team1Id, fixture.team2Id];
      const bothLocked = teamIds.every(teamId => {
        const sub = submissions?.[teamId] || {};
        return (sub.lockedAt || sub.revealedAt || sub.revealId) && !sub.unlockedAt;
      });
      const scoreMatch = approvedMatchByFixtureId[fixture.id] || (showPublicDetails ? approvedMatchList.find(match => matchBelongsToFixture(match, fixture, teams)) : null);
      // Lineups may only be sourced from an approved match, never a pending/unapproved
      // one -- otherwise a score an admin is still entering would leak partial or
      // one-sided lineup data before both captains lock and reveal.
      const lineupMatch = scoreMatch;
      const bothLineupsAvailable = teamIds.every(teamId => hasLineupForTeam(teamId, submissions, reveal, teams[teamId], lineupMatch, fixture, teams));
      const hasUnlockedLineup = teamIds.some(teamId => submissions?.[teamId]?.unlockedAt);
      map[fixture.id] = {
        submissions,
        reveal,
        scoreMatch,
        lineupMatch,
        lineupReady: (bothLineupsAvailable || !!reveal || bothLocked) && !hasUnlockedLineup,
        scoreReady: !!scoreMatch
      };
      return map;
    }, {});
  }, [approvedMatchByFixtureId, approvedMatchList, visibleLineupSubmissions, matchList, revealedByScheduleId, showPublicDetails, teams]);

  const teamOptions = useMemo(() =>
    Object.values(teams || {})
      .filter(t => filterGroup === 'all' || t.group === filterGroup)
      .sort((a, b) => (a.group || '').localeCompare(b.group || '') || (a.groupOrder || 0) - (b.groupOrder || 0) || (a.gradient || 0) - (b.gradient || 0))
  , [teams, filterGroup]);

  // Group by round
  const rounds = useMemo(() => {
    const map = {};
    matchList.forEach(m => {
      const key = `${m.round}-${m.date}`;
      if (!map[key]) map[key] = { round: m.round, date: m.date, items: [] };
      map[key].items.push(m);
    });
    return Object.values(map).sort((a, b) => (a.round - b.round) || a.date.localeCompare(b.date));
  }, [matchList]);

  const timeline = useMemo(() => {
    const bufferCards = filterGroup === 'all' && filterTeam === 'all'
      ? bufferItems.map(item => ({ type: 'buffer', date: item.date, id: item.id, item }))
      : [];
    return [
      ...rounds.map(round => ({ type: 'round', date: round.date, id: `${round.round}-${round.date}`, round })),
      ...bufferCards
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'buffer' ? -1 : 1));
  }, [bufferItems, filterGroup, filterTeam, rounds]);


  const visibleRoundCount = useMemo(() => timeline.filter(entry => {
    if (entry.type === 'buffer') return filterStatus === 'all' && filterGroup === 'all' && filterTeam === 'all';
    return entry.round.items.some(m => {
      const details = fixtureDetailsById[m.id] || {};
      const complete = m.status === 'completed' || details.scoreReady;
      if (filterStatus === 'upcoming' && complete) return false;
      if (filterStatus === 'completed' && !complete) return false;
      if (filterGroup !== 'all' && m.group !== filterGroup) return false;
      if (filterTeam !== 'all' && m.team1Id !== filterTeam && m.team2Id !== filterTeam) return false;
      return true;
    });
  }).length, [timeline, filterStatus, filterGroup, filterTeam, fixtureDetailsById]);

  if (matchList.length === 0) {
    return (
      <main className="container court-mode">
        <div className="page-title">
          <h1>Schedule</h1>
          <p>Fixtures load from Firebase — auto-seeded on first launch.</p>
        </div>
        <div className="card center muted" data-testid="schedule-empty">No schedule yet. Sign in as admin to build one.</div>
      </main>
    );
  }

  return (
    <main className="container schedule-page-v2 app-section court-mode" data-testid="schedule-page">
      <section className="schedule-v2-hero app-hero">
        <span className="schedule-v2-kicker">Season schedule</span>
        <h1>Match Center</h1>
        <p>Browse every round, reveal public lineups, view approved scores, and jump into weekly picks.</p>
        <div className="schedule-v2-hero-stats"><span>{matchList.length} matches</span><span>{rounds.length} rounds</span><span>{approvedMatchList.length} approved scores</span></div>
      </section>

      <section className="schedule-v2-filter-card app-card app-sticky-mobile">
        <div className="schedule-v2-quick-filter-shell">
          <div className="schedule-v2-quick-filters" aria-label="Schedule quick filters">
          {[
            ['all', 'All'],
            ['upcoming', 'Upcoming'],
            ['completed', 'Completed']
          ].map(([value, label]) => (
            <button key={value} type="button" className={filterStatus === value ? 'active' : ''} onClick={() => setFilterStatus(value)}>{label}</button>
          ))}
          <span className="schedule-v2-filter-divider" aria-hidden="true" />
          {[
            ['all', 'All groups'],
            ['A', 'Group A'],
            ['B', 'Group B'],
            ['PLAYOFF', 'Playoffs']
          ].map(([value, label]) => (
            <button key={`group-${value}`} type="button" className={filterGroup === value ? 'active group' : 'group'} onClick={() => { setFilterGroup(value); setFilterTeam('all'); }}>{label}</button>
          ))}
          </div>
        </div>
        <div className="schedule-v2-filter-grid">
          <label>
            <span className="field-label">Group</span>
            <select className="select" value={filterGroup} onChange={e => { setFilterGroup(e.target.value); setFilterTeam('all'); }} data-testid="schedule-group-filter">
              <option value="all">All</option>
              <option value="A">Group A</option>
              <option value="B">Group B</option>
              <option value="PLAYOFF">Playoffs</option>
            </select>
          </label>
          <label>
            <span className="field-label">Team</span>
            <select className="select" value={filterTeam} onChange={e => setFilterTeam(e.target.value)} data-testid="schedule-team-filter">
              <option value="all">All Teams</option>
              {teamOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>
      </section>

      {isSignedIn && (
        <WeeklyBettingPanel
          fixtures={matchList}
          teams={teams}
          fixtureDetailsById={fixtureDetailsById}
          predictions={predictions}
          leaderboard={betLeaderboard}
          coins={coins}
          isSignedIn={isSignedIn}
          selectedFixtureId={selectedBet.fixtureId}
          selectedPick={selectedBet.pickTeamId}
          stake={betStake}
          onStake={setBetStake}
          busy={betBusy}
          toast={betToast}
          onPick={selectScheduleBet}
          onConfirm={confirmScheduleBet}
          onIncrease={increaseScheduleBet}
          onSwitch={switchScheduleBet}
        />
      )}

      {visibleRoundCount === 0 && (
        <div className="schedule-v2-empty app-empty" data-testid="schedule-filter-empty">
          <strong>No matches found</strong>
          <span>Try a different status, group, or team filter.</span>
        </div>
      )}

      {timeline.map((entry) => {
        if (entry.type === 'buffer') {
          const item = entry.item;
          return (
            <div className="card center muted" key={item.id} data-testid="schedule-buffer-week">
              <strong>{item.title || 'Buffer week'}</strong>
              <div>{formatDate(item.date)}</div>
            </div>
          );
        }

        const r = entry.round;
        const visible = r.items.filter(m => {
          const details = fixtureDetailsById[m.id] || {};
          const complete = m.status === 'completed' || details.scoreReady;
          if (filterStatus === 'upcoming' && complete) return false;
          if (filterStatus === 'completed' && !complete) return false;
          if (filterGroup !== 'all' && m.group !== filterGroup) return false;
          if (filterTeam !== 'all' && m.team1Id !== filterTeam && m.team2Id !== filterTeam) return false;
          return true;
        }).sort((a, b) => (a.group.localeCompare(b.group)) || a.time.localeCompare(b.time));
        if (visible.length === 0) return null;

        const roundKey = `${r.round}-${r.date}`;
        // A playoff fixture with no date set yet (r.date === '') sorts as "less than"
        // any real date -- without the !!r.date guard it read as always-past and the
        // round rendered collapsed by default, looking empty until manually expanded.
        const isPast = !!r.date && r.date < todayIso();
        // Default: past rounds collapsed, current/future open
        const isCollapsed = roundKey in collapsedRounds ? collapsedRounds[roundKey] : isPast;
        const toggleRound = () => setCollapsedRounds(prev => ({ ...prev, [roundKey]: !isCollapsed }));

        const completedCount = visible.filter(m => {
          const details = fixtureDetailsById[m.id] || {};
          return m.status === 'completed' || details.scoreReady;
        }).length;
        const upcomingCount = visible.length - completedCount;

        return (
          <div className="schedule-v2-round app-list-card" key={roundKey} data-testid={`schedule-round-${r.round}`}>
            {/* Collapsible header */}
            <button
              type="button"
              onClick={toggleRound}
              className="schedule-v2-round-head"
              aria-expanded={!isCollapsed}
            >
              <div className="schedule-v2-round-title">
                <span className="schedule-v2-week-pill">{visible[0]?.group === 'PLAYOFF' ? (visible[0]?.stageLabel || 'Playoffs') : `Week ${r.round}`}</span>
                <span className="schedule-v2-round-date">{formatDate(r.date)}</span>
                <span className="schedule-v2-round-progress">{visible.length} matches · {upcomingCount} upcoming · {completedCount} done</span>
                {filterGroup === 'all' && (() => {
                  const grpA = visible.filter(m => m.group === 'A');
                  const grpB = visible.filter(m => m.group === 'B');
                  const doneA = grpA.filter(m => m.status === 'completed' || (fixtureDetailsById[m.id] || {}).scoreReady).length;
                  const doneB = grpB.filter(m => m.status === 'completed' || (fixtureDetailsById[m.id] || {}).scoreReady).length;
                  return (
                    <div className="schedule-v2-round-summary">
                      {grpA.length > 0 && <span className="group-a">A {doneA}/{grpA.length}</span>}
                      {grpB.length > 0 && <span className="group-b">B {doneB}/{grpB.length}</span>}
                    </div>
                  );
                })()}
              </div>
              <span className="schedule-v2-collapse-copy"><small>{isCollapsed ? 'Tap to view matches' : 'Hide matches'}</small><span className={`schedule-v2-chevron${isCollapsed ? '' : ' open'}`}>▶</span></span>
            </button>

            {!isCollapsed && (() => {
              const groupA = visible.filter(m => m.group === 'A');
              const groupB = visible.filter(m => m.group === 'B');
              const groupPlayoff = visible.filter(m => m.group === 'PLAYOFF');
              const renderGroup = (label, items) => {
                if (items.length === 0) return null;
                const doneCount = items.filter(m => {
                  const d = fixtureDetailsById[m.id] || {};
                  return m.status === 'completed' || d.scoreReady;
                }).length;
                const groupTitle = label === 'PLAYOFF' ? (items[0]?.stageLabel || 'Playoffs') : `Group ${label}`;
                return (
                  <div key={label} className={`schedule-v2-group schedule-v2-group-${label.toLowerCase()}`}>
                    <div className="schedule-v2-group-head">
                      <span>{groupTitle}</span>
                      {doneCount > 0 && <small>✓ {doneCount}/{items.length} done</small>}
                    </div>
                    <div className="schedule-v2-group-list">
                      {items.map(m => {
                        const details = fixtureDetailsById[m.id] || {};
                        return (
                          <div key={m.id}>
                            {(m.status === 'completed' || m.status === 'cancelled') && (
                              <div style={{ display: 'flex', gap: '.3rem', marginBottom: '.2rem' }}>
                                {m.status === 'completed' && <span className="schedule-v2-state-badge played">Played</span>}
                                {m.status === 'cancelled' && <span className="schedule-v2-state-badge cancelled">Cancelled</span>}
                              </div>
                            )}
                            <MatchRow
                              m={m}
                              t1={teams[m.team1Id]}
                              t2={teams[m.team2Id]}
                              isCompleted={m.status === 'completed' || details.scoreReady}
                              lineupReady={!!details.lineupReady}
                              scoreReady={!!details.scoreReady}
                              lineupOpen={!!openLineups[m.id]}
                              scoreOpen={!!openScores[m.id]}
                              onToggleLineup={() => setOpenLineups(prev => ({ ...prev, [m.id]: !prev[m.id] }))}
                              onToggleScore={() => setOpenScores(prev => ({ ...prev, [m.id]: !prev[m.id] }))}
                              submissions={details.submissions || {}}
                              reveal={details.reveal}
                              match={details.scoreMatch || details.lineupMatch}
                              teams={teams}
                              showPublicDetails={showPublicDetails}
                              onBet={isSignedIn ? (fixture) => {
                                setSelectedBet({ fixtureId: fixture.id, pickTeamId: '' });
                                document.querySelector('[data-testid=\"schedule-weekly-betting\"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              } : null}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              };
              return (
                <div className="schedule-v2-round-body">
                  {renderGroup('A', groupA)}
                  {renderGroup('B', groupB)}
                  {renderGroup('PLAYOFF', groupPlayoff)}
                </div>
              );
            })()}
          </div>
        );
      })}
    </main>
  );
}
