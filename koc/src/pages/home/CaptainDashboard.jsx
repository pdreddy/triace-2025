import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ref, update } from 'firebase/database';
import { db, ensureAuth, PATHS } from '../../firebase';
import { recordLineupAudit, writeAuditLog } from '../../services/AuditService';
import { DEFAULT_ELIGIBILITY_RULES } from '../../utils/eligibilityRules';
import { resolveMatchTeams, lineWinnerSide } from '../../utils/matchTeams';
import { CaptainCapacityCard, buildCaptainCapacityRows } from '../../components/CaptainCapacity';
import TeamLogo from '../../components/TeamLogo';
import { WhatsAppShareButton } from '../../components/WhatsAppIcon';
import {
  formatDate, fixtureTeams, timeLabel,
  selectedNames, buildDashboardLineupLines, validateDashboardLineup, formatPlayers,
  revealedRecordRows, whatsappMessage, scoreEntryHref, statusForFixture,
  LINE_LABELS, formatCompletedSetScore, lineupSlotsFor
} from './captainHelpers';

function LineupRoleSelect({ team, slots, selected, onChange, readOnly, optionErrors = {} }) {
  const selectedSet = new Set(selected.filter(Boolean));
  const renderSlot = (slotIdx) => {
    const slot = slots[slotIdx];
    return (
      <label className="field" key={`${slot.code}-${slotIdx}`}>
        <div className="field-label">{slot.code} · {slot.label}</div>
        <select className="select" value={selected[slotIdx] || ''} onChange={e => onChange(slotIdx, e.target.value)} disabled={readOnly} data-testid={`dashboard-lineup-slot-${slotIdx}`}>
          <option value="">— Choose player —</option>
          {(team?.players || []).map((player, playerIdx) => {
            const value = String(playerIdx);
            return <option key={`${player.name}-${playerIdx}`} value={value} disabled={selectedSet.has(value) && selected[slotIdx] !== value}>{optionErrors[`${slotIdx}:${value}`] ? `⚠️ ${player.name}` : player.name}</option>;
          })}
        </select>
      </label>
    );
  };
  // Group consecutive slots by code so both round-robin (1 singles + 2 doubles
  // pairs) and playoff (3 singles + 2 doubles pairs) layouts render correctly.
  const groups = [];
  slots.forEach((slot, idx) => {
    const last = groups[groups.length - 1];
    if (last && last.code === slot.code) last.indices.push(idx);
    else groups.push({ code: slot.code, indices: [idx] });
  });
  return (
    <div className="dashboard-lineup-roles">
      {groups.map(group => (
        <div className={`dashboard-lineup-row${group.indices.length === 1 ? ' dashboard-lineup-singles' : ''}`} key={`${group.code}-${group.indices[0]}`}>
          <h4>{group.indices.length === 1 ? `Singles ${group.code.slice(1)}` : `Doubles ${group.code.slice(1)}`}</h4>
          {group.indices.length === 1
            ? renderSlot(group.indices[0])
            : <div className="dashboard-lineup-pair">{group.indices.map(idx => renderSlot(idx))}</div>}
        </div>
      ))}
    </div>
  );
}

const OpponentCapacityPreview = React.memo(function OpponentCapacityPreview({ opponent, teams, matches, eligibilityRules, lineupSubmissions }) {
  const rows = useMemo(() => opponent ? buildCaptainCapacityRows(opponent, teams, matches, eligibilityRules, lineupSubmissions) : [], [opponent, teams, matches, eligibilityRules, lineupSubmissions]);
  if (!opponent) return null;
  const highlighted = [...rows]
    .sort((a, b) => (b.warnings.length - a.warnings.length) || (b.totalMatchDays - a.totalMatchDays) || a.name.localeCompare(b.name))
    .slice(0, 6);
  return (
    <div className="opponent-capacity-panel" data-testid={`opponent-capacity-${opponent.id}`}>
      <div>
        <h4>{opponent.name} capacity</h4>
        <p className="hint">Preview is hidden by default and shown only for this scheduled match.</p>
      </div>
      <div className="opponent-capacity-grid">
        {highlighted.map(row => (
          <div key={row.name} className={row.warnings.length ? 'opponent-capacity-row warn' : 'opponent-capacity-row'}>
            <strong>{row.name}</strong>
            <span>S {row.singlesDays} · Total {row.totalMatchDays} · Partner {row.maxPartner}</span>
            <small>{row.warnings.length ? row.warnings.join(', ') : 'Available'}</small>
          </div>
        ))}
      </div>
    </div>
  );
});

const CaptainFixtureCard = React.memo(function CaptainFixtureCard({ item, teams, captainTeam, completed, lineupSubmission, opponentSubmission, revealedLineup, matches, eligibilityRules, session, onRefresh }) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selectionWarning, setSelectionWarning] = useState('');
  const [showOpponentCapacity, setShowOpponentCapacity] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [dateDraft, setDateDraft] = useState(item.date || '');
  const [timeDraft, setTimeDraft] = useState(item.time || '');
  const [locationDraft, setLocationDraft] = useState(item.location || '');
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const { team1, team2 } = fixtureTeams(item, teams);
  const opponent = item.team1Id === captainTeam.id ? team2 : team1;
  const locked = !!lineupSubmission?.lockedAt && !lineupSubmission?.unlockedAt;
  const revealed = !!revealedLineup?.revealId
    || (!!lineupSubmission?.revealedAt && !lineupSubmission?.unlockedAt)
    || (!!lineupSubmission?.lockedAt && !lineupSubmission?.unlockedAt
        && !!opponentSubmission?.lockedAt && !opponentSubmission?.unlockedAt);
  const scoreAlreadySaved = !!lineupSubmission?.scoreSavedAt;
  const isPlayoff = item?.matchType === 'playoff' || !item?.group;
  const slots = lineupSlotsFor(item);
  const status = statusForFixture(completed, lineupSubmission, opponentSubmission);
  const lineupStripText = completed ? 'Completed' : locked ? 'Submitted' : 'Needs lineup';
  const opponentStripText = opponentSubmission?.submittedAt ? 'Submitted' : 'Waiting';
  const scoreStripText = scoreAlreadySaved ? 'Saved' : revealed && !completed ? 'Ready' : 'Locked';
  const errors = validateDashboardLineup(captainTeam, selected, matches, teams, eligibilityRules, slots);
  const names = selectedNames(captainTeam, selected, slots);
  const canSubmit = !completed && !locked && errors.length === 0;
  const waText = whatsappMessage(item, captainTeam, opponent, captainTeam?.players?.find(p => p.isCaptain)?.name || captainTeam?.players?.[0]?.name || session.teamName, lineupSubmission, opponentSubmission, revealedLineup);
  const waHref = `https://wa.me/?text=${encodeURIComponent(waText)}`;

  useEffect(() => {
    if (lineupSubmission?.selected) setSelected(lineupSubmission.selected);
  }, [lineupSubmission?.selected]);

  // If an admin returns (unlocks) a previously-submitted lineup, `locked` flips
  // from true to false and the drawer switches back to the editable form -- but
  // without this, a leftover "✅ Submitted & Locked" banner from the earlier
  // submit stayed on screen, contradicting the now-editable form beneath it.
  useEffect(() => {
    setMessage('');
  }, [locked]);

  useEffect(() => {
    if (!editingSchedule) {
      setDateDraft(item.date || '');
      setTimeDraft(item.time || '');
      setLocationDraft(item.location || '');
    }
  }, [item.date, item.time, item.location, editingSchedule]);

  const optionErrors = useMemo(() => {
    const map = {};
    slots.forEach((_, slotIdx) => {
      (captainTeam?.players || []).forEach((player, playerIdx) => {
        const next = [...selected];
        next[slotIdx] = String(playerIdx);
        const nextErrors = validateDashboardLineup(captainTeam, next, matches, teams, eligibilityRules, slots)
          .filter(error => !error.startsWith('Select all '));
        if (nextErrors.length > 0) map[`${slotIdx}:${playerIdx}`] = nextErrors[0];
      });
    });
    return map;
  }, [captainTeam, selected, matches, teams, eligibilityRules, slots]);

  const applySmartFill = () => {
    const players = captainTeam?.players || [];
    const base = slots.map((_, idx) => selected[idx] || '');
    const used = new Set(base.filter(Boolean));
    if (used.size !== base.filter(Boolean).length) {
      setSelectionWarning('A player can only appear in one lineup role.');
      return;
    }

    const search = (idx, draft, usedPlayers) => {
      if (idx >= slots.length) {
        return validateDashboardLineup(captainTeam, draft, matches, teams, eligibilityRules, slots).length === 0 ? draft : null;
      }
      if (draft[idx]) return search(idx + 1, draft, usedPlayers);
      for (let playerIdx = 0; playerIdx < players.length; playerIdx += 1) {
        const value = String(playerIdx);
        if (usedPlayers.has(value)) continue;
        const nextDraft = [...draft];
        const nextUsed = new Set(usedPlayers);
        nextDraft[idx] = value;
        nextUsed.add(value);
        const found = search(idx + 1, nextDraft, nextUsed);
        if (found) return found;
      }
      return null;
    };

    const filled = search(0, base, used);
    if (filled) {
      setSelected(filled);
      setSelectionWarning('');
      return;
    }
    setSelectionWarning('Smart fill could not find a valid lineup with the current roster and KOC eligibility limits. Adjust existing selections or review player capacity.');
  };

  const setSlot = (idx, value) => setSelected(prev => {
    const next = [...prev];
    next[idx] = value;
    const nextErrors = validateDashboardLineup(captainTeam, next, matches, teams, eligibilityRules, slots)
      .filter(error => !error.startsWith('Select all '));
    setSelectionWarning(nextErrors[0] || '');
    return next;
  });

  const submitLineup = async () => {
    const validationErrors = validateDashboardLineup(captainTeam, selected, matches, teams, eligibilityRules, slots);
    if (validationErrors.length) {
      const now = Date.now();
      recordLineupAudit({ actionType: 'Lineup Validation Failed', session, scheduleId: item.id, teamId: captainTeam.id, metadata: { validationErrors, lastUpdatedAt: now } }).catch(() => {});
      return;
    }
    const now = Date.now();
    const revealId = null;
    const payload = {
      scheduleId: item.id,
      teamId: captainTeam.id,
      opponentTeamId: opponent?.id || '',
      selected,
      lineup: buildDashboardLineupLines(names, slots),
      submissionStatus: 'submitted_locked',
      submittedAt: now,
      lockedAt: now,
      whatsappShared: lineupSubmission?.whatsappShared || false,
      validationErrors: [],
      lastUpdatedAt: now,
      version: (lineupSubmission?.version || 0) + 1,
      revealedAt: lineupSubmission?.revealedAt || null,
      revealId
    };
    const metaPayload = {
      scheduleId: item.id,
      teamId: captainTeam.id,
      opponentTeamId: opponent?.id || '',
      submissionStatus: payload.submissionStatus,
      submittedAt: now,
      lockedAt: now,
      whatsappShared: payload.whatsappShared,
      whatsappSharedAt: lineupSubmission?.whatsappSharedAt || null,
      lastUpdatedAt: now,
      version: payload.version,
      revealedAt: payload.revealedAt,
      revealId: payload.revealId
    };
    const updates = {
      [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}`]: payload,
      [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}`]: metaPayload
    };
    try {
      setBusy(true);
      await ensureAuth();
      await update(ref(db), updates);
      await recordLineupAudit({ actionType: 'Lineup Submitted & Locked', session, scheduleId: item.id, teamId: captainTeam.id, metadata: { submittedAt: now, lockedAt: now, revealedAt: payload.revealedAt, validationErrors: payload.validationErrors, lastUpdatedAt: now } });
      setMessage('✅ Submitted & Locked');
    } catch (e) {
      setMessage(`Save failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const saveScheduleDetails = async () => {
    const nextDate = dateDraft.trim();
    const nextTime = timeDraft.trim();
    const nextLocation = locationDraft.trim();
    if (!nextDate) {
      setScheduleMessage('Save failed: date is required.');
      return;
    }
    setScheduleSaving(true);
    setScheduleMessage('');
    try {
      await ensureAuth();
      await update(ref(db, `${PATHS.schedule}/${item.id}`), { date: nextDate, time: nextTime, location: nextLocation });
      await writeAuditLog({
        actionType: 'Fixture Date/Time/Location Edited',
        session,
        targetType: 'schedule',
        targetId: item.id,
        oldValue: { date: item.date || '', time: item.time || '', location: item.location || '' },
        newValue: { date: nextDate, time: nextTime, location: nextLocation }
      });
      setEditingSchedule(false);
      setScheduleMessage('✅ Date, time & location updated');
      onRefresh();
    } catch (e) {
      setScheduleMessage(`Save failed: ${e.message}`);
    } finally {
      setScheduleSaving(false);
    }
  };

  const markWhatsappShared = async () => {
    const now = Date.now();
    try {
      await ensureAuth();
      await update(ref(db), { [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/whatsappShared`]: true, [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/whatsappSharedAt`]: now, [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/lastUpdatedAt`]: now, [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/whatsappShared`]: true, [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/whatsappSharedAt`]: now, [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/lastUpdatedAt`]: now });
      await recordLineupAudit({ actionType: 'Lineup WhatsApp Shared', session, scheduleId: item.id, teamId: captainTeam.id, metadata: { whatsappSharedAt: now, lastUpdatedAt: now } });
    } catch (e) {
      setMessage(`WhatsApp status failed: ${e.message}`);
    }
  };

  return (
    <article className={`captain-fixture-card app-card${completed ? ' cfc-completed' : ''}`} data-testid={`captain-fixture-${item.id}`}>
      <div className="cfc-premium-bg" aria-hidden="true" />
      <div className="captain-fixture-main">
        <div className="cfc-info">
          <div className="cfc-round"><span>Round {item.round || '—'}</span><span>{formatDate(item.date)}</span><span>{item.time || 'TBD'}</span><span>📍 {item.location || 'Location TBD'}</span></div>
          {!completed && (
            editingSchedule ? (
              <div className="cfc-schedule-edit" data-testid={`edit-schedule-form-${item.id}`}>
                <label className="field">
                  <div className="field-label">Date</div>
                  <input className="input" type="date" value={dateDraft} onChange={e => setDateDraft(e.target.value)} disabled={scheduleSaving} data-testid={`edit-schedule-date-${item.id}`} />
                </label>
                <label className="field">
                  <div className="field-label">Time</div>
                  <input className="input" value={timeDraft} onChange={e => setTimeDraft(e.target.value)} placeholder="e.g. 7:15 PM" disabled={scheduleSaving} data-testid={`edit-schedule-time-${item.id}`} />
                </label>
                <label className="field">
                  <div className="field-label">Location</div>
                  <input className="input" value={locationDraft} onChange={e => setLocationDraft(e.target.value)} placeholder="Court / venue address" disabled={scheduleSaving} data-testid={`edit-schedule-location-${item.id}`} />
                </label>
                <div style={{ display: 'flex', gap: '.4rem', marginTop: '.35rem' }}>
                  <button type="button" className="btn small success" onClick={saveScheduleDetails} disabled={scheduleSaving} data-testid={`save-schedule-${item.id}`}>{scheduleSaving ? 'Saving...' : 'Save'}</button>
                  <button type="button" className="btn small ghost" onClick={() => { setEditingSchedule(false); setDateDraft(item.date || ''); setTimeDraft(item.time || ''); setLocationDraft(item.location || ''); }} disabled={scheduleSaving}>Cancel</button>
                </div>
                {scheduleMessage && <div className={scheduleMessage.startsWith('✅') ? 'success-box' : 'error-box'} style={{ marginTop: '.35rem' }}>{scheduleMessage}</div>}
              </div>
            ) : (
              <button type="button" className="btn small ghost cfc-btn-edit-schedule" onClick={() => setEditingSchedule(true)} data-testid={`edit-schedule-${item.id}`}>✏️ Edit date/time/location</button>
            )
          )}
          {scheduleMessage && !editingSchedule && <div className={scheduleMessage.startsWith('✅') ? 'success-box' : 'error-box'} style={{ marginTop: '.35rem' }}>{scheduleMessage}</div>}
          <div className="cfc-match-stage">
            <div className="cfc-team-block">
              <TeamLogo team={team1} size={48} className="cfc-team-logo" />
              <span>{team1?.name || 'TBD'}</span>
            </div>
            <div className="cfc-vs-pill">VS</div>
            <div className="cfc-team-block cfc-team-block-right">
              <TeamLogo team={team2} size={48} className="cfc-team-logo" />
              <span>{team2?.name || 'TBD'}</span>
            </div>
          </div>
          <div className="cfc-teams"><span className="cfc-group">Group {item.group || team1?.group || team2?.group || '—'}</span></div>
          <div className="cfc-status-row">
            <span className={status.className}>{status.label}</span>
            <span className="cfc-opp-status">
              Opponent: {opponentSubmission?.submittedAt
                ? <strong style={{ color: '#15803d' }}>Submitted {timeLabel(opponentSubmission.submittedAt)}</strong>
                : <span style={{ color: '#94a3b8' }}>Waiting...</span>}
            </span>
          </div>
          <div className="cfc-status-strip app-list-card" aria-label="Captain match status">
            <span><small>Your lineup</small><strong title={lineupStripText}>{lineupStripText}</strong></span>
            <span><small>Opponent</small><strong title={opponentStripText}>{opponentStripText}</strong></span>
            <span><small>Score</small><strong title={scoreStripText}>{scoreStripText}</strong></span>
          </div>
          {!locked && !completed && <div style={{ fontSize: '.75rem', color: '#b45309', marginTop: '.25rem', display: 'flex', alignItems: 'center', gap: '.3rem' }}><span>⚠️</span> Submit your lineup before score entry.</div>}
          {scoreAlreadySaved && !isPlayoff && !completed && <div style={{ fontSize: '.75rem', color: '#15803d', marginTop: '.25rem', display: 'flex', alignItems: 'center', gap: '.3rem' }}><span>✅</span> Score submitted {timeLabel(lineupSubmission.scoreSavedAt)}.</div>}
        </div>
        <div className="captain-fixture-actions">
          {!completed && !locked && <button type="button" className="btn small cfc-btn-lines cfc-primary-action" onClick={() => setExpanded(v => !v)} data-testid={`submit-lines-${item.id}`}>{expanded ? 'Hide lineup' : 'Submit lineup'}</button>}
          {locked && <button type="button" className="btn small cfc-btn-lines cfc-primary-action" onClick={() => setExpanded(v => !v)}>{expanded ? 'Hide status' : 'View status'}</button>}
          {!locked
            ? <button type="button" className="btn small ghost cfc-btn-score-disabled" disabled title="Submit your lineup first before entering the score" data-testid={`submit-score-${item.id}`}>Score</button>
            : scoreAlreadySaved && !isPlayoff
              ? <button type="button" className="btn small ghost cfc-btn-score-disabled" disabled title="Score already submitted for this match" data-testid={`submit-score-${item.id}`}>Score saved ✓</button>
              : revealed && !completed
                ? <Link className="btn small ghost cfc-secondary-link app-link-btn" to={scoreEntryHref(item, revealedLineup, lineupSubmission)} data-testid={`submit-score-${item.id}`}>Score</Link>
                : <button type="button" className="btn small ghost cfc-btn-score-disabled" disabled title="Waiting for both lineups to be revealed" data-testid={`submit-score-${item.id}`}>Score</button>}
          <button type="button" className="btn small ghost cfc-secondary-link cfc-more-actions-toggle app-link-btn" onClick={() => setShowMoreActions(v => !v)} aria-expanded={showMoreActions} aria-label={showMoreActions ? 'Show fewer match actions' : 'Show more match actions'}>
            <span className="cfc-more-label-full">{showMoreActions ? 'Less' : 'More actions'}</span>
            <span className="cfc-more-label-compact" aria-hidden="true">{showMoreActions ? 'Less' : 'More'}</span>
          </button>
          {showMoreActions && <button type="button" className="btn small ghost cfc-secondary-link cfc-btn-capacity" onClick={() => setShowOpponentCapacity(v => !v)} data-testid={`toggle-opponent-capacity-${item.id}`}>{showOpponentCapacity ? 'Hide capacity' : 'Opponent capacity'}</button>}
        </div>
      </div>
      {showOpponentCapacity && <OpponentCapacityPreview opponent={opponent} teams={teams} matches={matches} eligibilityRules={eligibilityRules} lineupSubmissions={{ [item.id]: { [opponent?.id]: opponentSubmission } }} />}
      {expanded && (
        <div className="dashboard-lineup-drawer">
          {message && <div className={message.startsWith('✅') ? 'success-box' : 'error-box'}>{message}</div>}
          {!locked ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '.5rem' }}><button type='button' className='btn small ghost' onClick={applySmartFill} disabled={busy} data-testid={`dashboard-lineup-smart-fill-${item.id}`}>Smart fill</button></div>
              <LineupRoleSelect team={captainTeam} slots={slots} selected={selected} onChange={setSlot} readOnly={busy} optionErrors={optionErrors} />
              {selectionWarning && <div className="error-box" role="alert" style={{ whiteSpace: 'pre-line' }} data-testid={`lineup-selection-warning-${item.id}`}>{selectionWarning}</div>}
              {errors.length > 0 && <div className="error-box" role="alert" style={{ whiteSpace: 'pre-line' }}>{errors.join('\n')}</div>}
              <div className="dashboard-sticky-actions"><button className="btn success full" disabled={!canSubmit || busy} onClick={submitLineup} data-testid={`lock-lineup-${item.id}`}>{busy ? 'Submitting...' : 'Submit & Lock Lineup'}</button></div>
            </>
          ) : (
            <div className="dashboard-submitted-panel">
              <h3>✅ Submitted & Locked</h3>
              <p>Submitted<br /><strong>{timeLabel(lineupSubmission.submittedAt)}</strong></p>
              <p>WhatsApp<br /><strong>{revealed ? (lineupSubmission.whatsappShared ? `WhatsApp Shared ${timeLabel(lineupSubmission.whatsappSharedAt)}` : 'Not Shared') : 'Available after both teams lock'}</strong></p>
              {revealed && (
                <WhatsAppShareButton
                  href={waHref}
                  onClick={markWhatsappShared}
                  label="Share Lineups"
                  ariaLabel={`Share ${captainTeam?.name || 'lineup'} via WhatsApp`}
                  testId={`share-lineup-whatsapp-${item.id}`}
                />
              )}
              <button className="btn ghost" type="button" onClick={onRefresh}>Refresh</button>
              <p className="hint">Last Updated<br />{timeLabel(lineupSubmission.lastUpdatedAt)}</p>
              {revealed && <div className="lineup-reveal"><h4>Revealed Lineups {(revealedLineup?.revealCode || lineupSubmission?.revealId) ? `· Code ${revealedLineup?.revealCode || lineupSubmission?.revealId}` : ''}</h4>{revealedRecordRows(revealedLineup, captainTeam.id, opponent?.id, lineupSubmission, opponentSubmission, item).map(row => <div key={row.label}><strong>{row.label}:</strong> {formatPlayers(row.mine)} <strong>vs</strong> {formatPlayers(row.theirs)}</div>)}</div>}
              {!revealed && <p className="hint">Lineup details and WhatsApp sharing stay hidden until both captains submit and lock.</p>}
            </div>
          )}
        </div>
      )}
    </article>
  );
});

function CompletedMatchDetails({ match, captainTeamId, teams }) {
  if (!match?.lines?.length) return <p className="muted" style={{ fontSize: '.85rem', margin: '.5rem 0 0' }}>No match line details available.</p>;

  const { team1, team2 } = resolveMatchTeams(match, teams);
  const t1Id = match.t1Id || (team1?.id);
  const isCaptainT1 = t1Id === captainTeamId;

  let mySets = 0, oppSets = 0, myGames = 0, oppGames = 0;
  const lines = match.lines.map((line, idx) => {
    const g1 = Number(line.g1 || 0), g2 = Number(line.g2 || 0);
    const winnerSide = lineWinnerSide(line, match);
    const myPlayers = (isCaptainT1 ? line.players?.team1 : line.players?.team2) || [];
    const oppPlayers = (isCaptainT1 ? line.players?.team2 : line.players?.team1) || [];
    const myGamesLine = isCaptainT1 ? g1 : g2;
    const oppGamesLine = isCaptainT1 ? g2 : g1;
    const iWon = winnerSide ? (isCaptainT1 ? winnerSide === 1 : winnerSide === 2) : myGamesLine > oppGamesLine;
    if (iWon) mySets++; else oppSets++;
    myGames += myGamesLine; oppGames += oppGamesLine;
    const label = line.label || LINE_LABELS[line.code] || line.type || `Line ${idx + 1}`;
    const setScores = (line.sets || []).map(set => formatCompletedSetScore(set, !isCaptainT1)).filter(Boolean);
    return { label, myPlayers, oppPlayers, myGames: myGamesLine, oppGames: oppGamesLine, iWon, setScores };
  });

  const myTeamName = isCaptainT1 ? (team1?.name || 'Your Team') : (team2?.name || 'Your Team');
  const oppTeamName = isCaptainT1 ? (team2?.name || 'Opponent') : (team1?.name || 'Opponent');
  const weWon = mySets > oppSets;
  const gameDiff = myGames - oppGames;
  const totalGames = myGames + oppGames;
  const gameShare = totalGames ? Math.round((myGames / totalGames) * 100) : 0;
  const decidedLines = lines.filter(line => line.myGames !== line.oppGames).length;
  const closestLine = [...lines].sort((a, b) => Math.abs(a.myGames - a.oppGames) - Math.abs(b.myGames - b.oppGames))[0];

  return (
    <div className="completed-score-detail" data-testid="completed-score-detail">
      <div className="completed-score-head">
        <span className={`tag ${weWon ? 'win' : 'lose'}`}>{weWon ? 'WIN' : 'LOSS'}</span>
        <span className="completed-score-point">Match point: {weWon ? myTeamName : oppTeamName} · Standings points: {weWon ? '1 earned' : '0 earned'}</span>
      </div>

      <div className="completed-score-metrics" aria-label="Completed match scoring summary">
        <div className="completed-score-metric">
          <span>Courts won</span>
          <strong>{mySets}–{oppSets}</strong>
          <small>{mySets} of {lines.length} lines</small>
        </div>
        <div className="completed-score-metric">
          <span>Total games</span>
          <strong>{myGames}–{oppGames}</strong>
          <small>{gameDiff > 0 ? '+' : ''}{gameDiff} · {gameShare}% share</small>
        </div>
        <div className="completed-score-metric">
          <span>Decided lines</span>
          <strong>{decidedLines}/{lines.length}</strong>
          <small>{closestLine ? `Closest: ${closestLine.label} ${closestLine.myGames}–${closestLine.oppGames}` : 'No line scores'}</small>
        </div>
      </div>

      <div className="completed-score-breakdown">
        <div className="completed-score-breakdown-head">
          <strong>Line-by-line scoring</strong>
          <span>Your score is shown first on every line.</span>
        </div>
        {lines.map((line, idx) => {
          const lineDiff = line.myGames - line.oppGames;
          return (
            <div key={idx} className={`completed-score-line ${line.iWon ? 'won' : 'lost'}`}>
              <span className="completed-score-icon" aria-hidden="true">{line.iWon ? '✓' : '×'}</span>
              <div className="completed-score-line-main">
                <div className="completed-score-line-top">
                  <strong>{line.label}</strong>
                  <span>{lineDiff > 0 ? '+' : ''}{lineDiff} games</span>
                </div>
                <div className="completed-score-players">
                  <span>{line.myPlayers.join(' & ') || '—'}</span>
                  <em>vs</em>
                  <span>{line.oppPlayers.join(' & ') || '—'}</span>
                </div>
                {line.setScores.length > 0 && (
                  <div className="completed-score-sets">
                    <strong>{line.setScores.join(' · ')}</strong>
                  </div>
                )}
              </div>
              <strong className="completed-score-line-score">{line.myGames}–{line.oppGames}</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CollapsibleDashboardSection({ title, description, icon, badge, defaultOpen = false, children, testid }) {
  return (
    <details className="card dashboard-collapsible" data-testid={testid} open={defaultOpen}>
      <summary className="dashboard-collapsible-summary">
        <span className="dashboard-collapsible-icon" aria-hidden="true">{icon}</span>
        <span className="dashboard-collapsible-copy">
          <strong>{title}</strong>
          {description && <small>{description}</small>}
        </span>
        {badge && <span className="dashboard-collapsible-badge">{badge}</span>}
      </summary>
      <div className="dashboard-collapsible-body">{children}</div>
    </details>
  );
}

function CompletedMatchWhatsappShare({ item, teams, captainTeam, opponent, lineupSubmission, opponentSubmission, revealedLineup, session }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const captainName = captainTeam?.players?.find(p => p.isCaptain)?.name || captainTeam?.players?.[0]?.name || session?.teamName;
  const waText = whatsappMessage(item, captainTeam, opponent, captainName, lineupSubmission, opponentSubmission, revealedLineup);
  const waHref = `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const markShared = async () => {
    const now = Date.now();
    try {
      setBusy(true);
      await ensureAuth();
      await update(ref(db), {
        [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/whatsappShared`]: true,
        [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/whatsappSharedAt`]: now,
        [`${PATHS.lineupSubmissions}/${item.id}/${captainTeam.id}/lastUpdatedAt`]: now,
        [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/whatsappShared`]: true,
        [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/whatsappSharedAt`]: now,
        [`${PATHS.lineupSubmissionMeta}/${item.id}/${captainTeam.id}/lastUpdatedAt`]: now
      });
      await recordLineupAudit({ actionType: 'Lineup WhatsApp Shared', session, scheduleId: item.id, teamId: captainTeam.id, metadata: { whatsappSharedAt: now, lastUpdatedAt: now } });
    } catch (e) {
      setMsg(`WhatsApp status failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: '.6rem', display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
      <WhatsAppShareButton
        href={waHref}
        onClick={markShared}
        label="Share Lineups"
        ariaLabel={`Share ${captainTeam?.name || 'lineup'} via WhatsApp`}
        testId={`share-lineup-whatsapp-completed-${item.id}`}
        busy={busy}
      />
      {lineupSubmission?.whatsappShared && <span className="hint">Shared {timeLabel(lineupSubmission.whatsappSharedAt)}</span>}
      {msg && <span className="hint" style={{ color: '#dc2626' }}>{msg}</span>}
    </div>
  );
}

function CompletedMatchList({ title, description, fixtures, teams, matches, captainTeam, lineupSubmissions, revealedLineups, session, emptyText, testid }) {
  const [expanded, setExpanded] = useState({});
  const toggle = id => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const findMatch = fixture => {
    if (!matches?.length) return null;
    // A match tagged with its own scheduleId belongs to that fixture only -- team-pair
    // matching is a fallback for legacy matches saved without one, so a regular-season
    // result can't attach itself to an unrelated fixture between the same two teams
    // (e.g. a playoff pairing of two teams that already met in the round robin).
    const byScheduleId = matches.find(m => {
      const scheduleId = m.scheduleId || m.matchScheduleId;
      return scheduleId && String(scheduleId) === String(fixture.id);
    });
    if (byScheduleId) return byScheduleId;
    return matches.find(m => {
      if (m.scheduleId || m.matchScheduleId) return false;
      const { team1, team2 } = resolveMatchTeams(m, teams);
      const ids = [team1?.id, team2?.id, m.t1Id, m.t2Id].filter(Boolean);
      return ids.includes(fixture.team1Id) && ids.includes(fixture.team2Id);
    }) || null;
  };

  return (
    <section className="card" style={{ marginTop: '1rem' }} data-testid={testid}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', alignItems: 'flex-start', marginBottom: '.75rem' }}>
        <div>
          <h2 style={{ margin: 0 }}>{title}</h2>
          {description && <p className="hint" style={{ margin: '.25rem 0 0' }}>{description}</p>}
        </div>
        <Link className="btn small ghost" to="/schedule">Full schedule</Link>
      </div>
      {fixtures.length === 0 ? <div className="muted center">{emptyText}</div> : (
        <div style={{ display: 'grid', gap: '.6rem' }}>
          {fixtures.map(item => {
            const { team1, team2 } = fixtureTeams(item, teams);
            const isOpen = !!expanded[item.id];
            const match = findMatch(item);
            const opponentId = item.team1Id === captainTeam?.id ? item.team2Id : item.team1Id;
            const opponent = teams?.[opponentId];
            const lineupSubmission = lineupSubmissions?.[item.id]?.[captainTeam?.id];
            const opponentSubmission = lineupSubmissions?.[item.id]?.[opponentId];
            const revealedLineup = Object.values(revealedLineups || {}).find(row => row.scheduleId === item.id);
            return (
              <div key={item.id} data-testid={`home-completed-${item.id}`} className={`completed-match-row${isOpen ? ' open' : ''}`}>
                <button type="button" onClick={() => toggle(item.id)} className="completed-match-row-toggle">
                  <span className="completed-match-row-caret" aria-hidden="true">{isOpen ? '▼' : '▶'}</span>
                  <div className="completed-match-row-copy">
                    <div className="completed-match-row-meta">Round {item.round || '—'} · {formatDate(item.date)} · {item.time || 'TBD'} · 📍 {item.location || 'Location TBD'}</div>
                    <div className="completed-match-row-teams">{team1?.name || 'TBD'} <span className="vs">vs</span> {team2?.name || 'TBD'}</div>
                  </div>
                  <span className="tag win completed-match-row-tag">Completed</span>
                </button>
                {isOpen && (
                  <div className="completed-match-row-body">
                    <CompletedMatchDetails match={match} captainTeamId={captainTeam?.id} teams={teams} />
                    {captainTeam && <CompletedMatchWhatsappShare item={item} teams={teams} captainTeam={captainTeam} opponent={opponent} lineupSubmission={lineupSubmission} opponentSubmission={opponentSubmission} revealedLineup={revealedLineup} session={session} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CaptainScheduleList({ fixtures, completedFixtures, teams, captainTeam, lineupSubmissions, revealedLineups, matches, eligibilityRules, session, lastRefreshed, onRefresh }) {
  return (
    <div data-testid="captain-scheduled-matches-card">
      <div className="dashboard-section-head">
        <div className="dashboard-section-title"><h2>Scheduled Matches</h2><p className="hint">Submit and lock one official lineup per match schedule ID.</p></div>
        <div className="dashboard-refresh"><button className="btn small ghost" onClick={onRefresh}>Refresh</button><span className="hint">Last Refreshed {timeLabel(lastRefreshed)}</span></div>
      </div>
      {fixtures.length === 0 ? <div className="muted center">No scheduled matches found for your team.</div> : (
        <div className="captain-fixture-list">
          {fixtures.map(item => {
            const opponentId = item.team1Id === captainTeam.id ? item.team2Id : item.team1Id;
            return <CaptainFixtureCard key={item.id} item={item} teams={teams} captainTeam={captainTeam} completed={false} lineupSubmission={lineupSubmissions?.[item.id]?.[captainTeam.id]} opponentSubmission={lineupSubmissions?.[item.id]?.[opponentId]} revealedLineup={Object.values(revealedLineups || {}).find(row => row.scheduleId === item.id)} matches={matches} eligibilityRules={eligibilityRules} session={session} onRefresh={onRefresh} />;
          })}
        </div>
      )}
      <CompletedMatchList title="Completed Matches" description="Tap a match to see line-by-line results." fixtures={completedFixtures} teams={teams} matches={matches} captainTeam={captainTeam} lineupSubmissions={lineupSubmissions} revealedLineups={revealedLineups} session={session} emptyText="No completed fixtures yet." testid="captain-completed-schedule-card" />
    </div>
  );
}

function TeamLogoManager({ team }) {
  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);

  const currentLogo = team?.logoUrl || null;

  async function saveLogoUrl(logoUrl) {
    setSaving(true);
    setMsg('');
    try {
      await ensureAuth();
      await update(ref(db, `${PATHS.teams}/${team.id}`), { logoUrl });
      setMsg('Logo updated! It may take a moment to refresh everywhere.');
      setOpen(false);
      setUrlInput('');
    } catch (e) {
      setMsg('Save failed: ' + (e.message || 'unknown error'));
    } finally {
      setSaving(false);
    }
  }

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) { setMsg('File too large (max 200 KB). Use a URL instead.'); return; }
    const reader = new FileReader();
    reader.onload = ev => saveLogoUrl(ev.target.result);
    reader.readAsDataURL(file);
  }

  function handleUrl(e) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    saveLogoUrl(urlInput.trim());
  }

  return (
    <div className="captain-logo-manager">
      <div className="captain-logo-manager-row">
        <TeamLogo team={team} size={44} />
        <div>
          <div style={{ fontWeight: 700, fontSize: '.95rem' }}>{team.name}</div>
          <button className="btn ghost small" style={{ marginTop: '.3rem' }} onClick={() => setOpen(o => !o)}>
            {open ? 'Cancel' : currentLogo ? 'Change Logo' : 'Upload Logo'}
          </button>
        </div>
      </div>
      {msg && <p style={{ marginTop: '.4rem', fontSize: '.85rem', color: msg.startsWith('Save failed') ? '#dc2626' : '#16a34a' }}>{msg}</p>}
      {open && (
        <div style={{ marginTop: '.75rem', background: 'rgba(255,255,255,0.05)', borderRadius: '.5rem', padding: '1rem', display: 'grid', gap: '.75rem' }}>
          <div>
            <label style={{ fontSize: '.8rem', opacity: 0.7, display: 'block', marginBottom: '.3rem' }}>Upload image file (PNG/SVG, max 200 KB)</label>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} disabled={saving} />
          </div>
          <div>
            <label style={{ fontSize: '.8rem', opacity: 0.7, display: 'block', marginBottom: '.3rem' }}>Or paste an image URL</label>
            <form onSubmit={handleUrl} style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
              <input
                type="url"
                className="form-input"
                placeholder="https://..."
                value={urlInput}
                onChange={e => setUrlInput(e.target.value)}
                disabled={saving}
                style={{ flex: 1, minWidth: '200px', fontSize: '.88rem' }}
              />
              <button type="submit" className="btn small" disabled={saving || !urlInput.trim()}>
                {saving ? 'Saving…' : 'Save URL'}
              </button>
            </form>
          </div>
          {currentLogo && (
            <button
              className="btn ghost small"
              style={{ color: '#dc2626', alignSelf: 'start' }}
              disabled={saving}
              onClick={() => saveLogoUrl('')}
            >
              Remove custom logo (revert to default)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function TeamSnapshot({ team, upcomingCount, completedCount, capacityRows }) {
  const rosterCount = team?.players?.length || 0;
  const blockedCount = capacityRows.filter(row => row.warnings.some(message => message.includes('reached'))).length;
  const warningCount = capacityRows.filter(row => row.warnings.length).length;
  return (
    <div data-testid="captain-team-snapshot">
      <TeamLogoManager team={team} />
      <div className="captain-snapshot-grid">
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">👥</span><div><div className="rl-lbl">Roster</div><div className="rl-val">{rosterCount} players · Captain: {team.players?.[0]?.name || team.captain || 'TBD'}</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">🏷️</span><div><div className="rl-lbl">Group / Auction</div><div className="rl-val">Group {team.group || '—'} · Spent ${Number(team.totalSpent || 0).toLocaleString()} · Left ${Number(team.moneyLeft || 0).toLocaleString()}</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">📅</span><div><div className="rl-lbl">Schedule</div><div className="rl-val">{upcomingCount} upcoming · {completedCount} completed</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">🚨</span><div><div className="rl-lbl">Capacity Risk</div><div className="rl-val">{blockedCount} capped · {warningCount} with warnings</div></div></div>
      </div>
    </div>
  );
}

function CaptainAiAnalytics({ team, teams, upcomingFixtures = [], upcomingCount, completedCount, capacityRows, overdueFixtures }) {
  const blockedPlayers = capacityRows.filter(row => row.warnings.some(message => message.includes('reached')));
  const warningPlayers = capacityRows.filter(row => row.warnings.length && !row.warnings.some(message => message.includes('reached')));
  const readyPlayers = capacityRows.filter(row => row.warnings.length === 0);
  const busiestPlayers = [...capacityRows].sort((a, b) => b.totalMatchDays - a.totalMatchDays || b.singlesDays - a.singlesDays).slice(0, 3);
  const safestPlayers = [...readyPlayers].sort((a, b) => a.totalMatchDays - b.totalMatchDays || a.singlesDays - b.singlesDays).slice(0, 3);
  const aiFocus = blockedPlayers.length > 0 ? 'Protect capped players' : warningPlayers.length > 0 ? 'Rotate near-cap players' : overdueFixtures.length > 0 ? 'Close overdue scores' : 'Optimize next lineup';
  const lineupLean = readyPlayers.length >= 4 ? `${readyPlayers.length} clear options for doubles rotation` : `${readyPlayers.length} clear options — check Captain Capacity before locking`;
  const riskSummary = [...blockedPlayers, ...warningPlayers].slice(0, 3).map(row => `${row.name}: ${row.warnings.join(', ')}`).join(' · ') || 'No active capacity risks';
  const safestSummary = safestPlayers.map(row => `${row.name} (${row.totalMatchDays} total, ${row.singlesDays} singles)`).join(' · ') || 'No fully clear player rows yet';
  const opponentLooks = upcomingFixtures.slice(0, 3).map(item => {
    const opponentId = item.team1Id === team?.id ? item.team2Id : item.team1Id;
    const opponent = teams?.[opponentId];
    const opponentCaptain = opponent?.players?.find(player => player.isCaptain)?.name || opponent?.players?.[0]?.name || 'TBD';
    const opponentRoster = opponent?.players?.length || 0;
    return {
      id: item.id,
      round: item.round || '—',
      date: item.date || 'TBD',
      name: opponent?.name || 'TBD opponent',
      captain: opponentCaptain,
      roster: opponentRoster,
      suggestion: opponentRoster >= 7 ? 'Scout depth before doubles pairings' : 'Confirm roster before locking lines'
    };
  });
  return (
    <details className="card ai-analytics-card" data-testid="captain-ai-analytics" open>
      <summary className="ai-analytics-summary">
        <span>🤖 Gayan AI Analytics Reference</span>
        <span className="tag">Tap to collapse</span>
      </summary>
      <p className="hint">Captain dashboard context for AI-assisted lineup and risk review, using capacity, schedule, and score status data already in the app.</p>
      <div className="rl-grid" style={{ marginTop: '.75rem' }}>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">🧠</span><div><div className="rl-lbl">Recommended focus</div><div className="rl-val">{aiFocus}</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">📈</span><div><div className="rl-lbl">Team context</div><div className="rl-val">{team?.name || 'Team'} · {upcomingCount} upcoming · {completedCount} completed</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">🚦</span><div><div className="rl-lbl">Risk feed</div><div className="rl-val">{blockedPlayers.length} capped · {warningPlayers.length} near cap · {overdueFixtures.length} overdue</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">✅</span><div><div className="rl-lbl">Safer rotation picks</div><div className="rl-val">{safestSummary}</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">♻️</span><div><div className="rl-lbl">Lineup balance</div><div className="rl-val">{lineupLean}</div></div></div>
        <div className="rl-item"><span className="rl-ic" aria-hidden="true">🔥</span><div><div className="rl-lbl">Workload leaders</div><div className="rl-val">{busiestPlayers.map(row => `${row.name} (${row.totalMatchDays})`).join(' · ') || 'No usage yet'}</div></div></div>
      </div>
      <div className="captain-ai-opponents" data-testid="captain-ai-opponents">
        <h3>Possible opponent suggestions</h3>
        {opponentLooks.length === 0 ? <p className="hint">No upcoming opponents available yet.</p> : opponentLooks.map(row => (
          <div key={row.id} className="captain-ai-opponent">
            <strong>Round {row.round}: {row.name}</strong>
            <span>{row.date} · Captain {row.captain} · {row.roster} roster spots</span>
            <em>{row.suggestion}</em>
          </div>
        ))}
      </div>
      <div className="rl-flag" style={{ marginTop: '.75rem' }}><span aria-hidden="true">📌</span><span>{riskSummary}</span></div>
    </details>
  );
}

function OwnerGaps({ overdueFixtures, capacityRows }) {
  const cappedPlayers = capacityRows.filter(row => row.warnings.some(message => message.includes('reached')));
  const nearCapPlayers = capacityRows.filter(row => row.warnings.length && !row.warnings.some(message => message.includes('reached')));
  return (
    <div data-testid="captain-owner-gaps">
      <h2>Owner Checks</h2>
      <p className="hint">Tight checklist before lines or score entry.</p>
      <div style={{ display: 'grid', gap: '.5rem' }}>
        {overdueFixtures.length > 0 && (
          <div className="rl-flag warn"><span aria-hidden="true">⏰</span><span>{overdueFixtures.length} past fixture(s) still need a completed/approved score.</span></div>
        )}
        {cappedPlayers.length > 0 && (
          <div className="rl-flag warn"><span aria-hidden="true">🚫</span><span>{cappedPlayers.length} player(s) are already at a hard capacity cap. Do not place them in capped lines.</span></div>
        )}
        {nearCapPlayers.length > 0 && (
          <div className="rl-flag warn"><span aria-hidden="true">⚠️</span><span>{nearCapPlayers.length} player(s) are one use away from a cap. Double-check lineup balance.</span></div>
        )}
        {overdueFixtures.length === 0 && cappedPlayers.length === 0 && nearCapPlayers.length === 0 && (
          <div className="rl-flag ok"><span aria-hidden="true">✅</span><span>No owner gaps detected right now.</span></div>
        )}
      </div>
    </div>
  );
}

function DangerBells({ rows }) {
  const warnings = rows
    .filter(row => row.warnings.length)
    .flatMap(row => row.warnings.map(message => ({ player: row.name, message })));
  return (
    <div data-testid="captain-danger-bells">
      <h2>🚨 Danger Bells</h2>
      <p className="hint">Players at or near eligibility capacity before you set lines.</p>
      {warnings.length === 0 ? (
        <div className="rl-flag ok"><span aria-hidden="true">✅</span><span>No capacity danger bells right now.</span></div>
      ) : (
        <div style={{ display: 'grid', gap: '.5rem' }}>
          {warnings.map((warning, idx) => (
            <div key={`${warning.player}-${warning.message}-${idx}`} className="rl-flag warn">
              <span aria-hidden="true">⚠️</span>
              <span><strong>{warning.player}</strong>: {warning.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CaptainDashboard({
  captainTeam, teams, matches, eligibilityRules = DEFAULT_ELIGIBILITY_RULES,
  lineupSubmissions = {}, revealedLineups = {}, session, lastRefreshed = Date.now(), onRefresh = () => {},
  upcomingCaptainFixtures, completedCaptainFixtures, overdueFixtures, capacityRows
}) {
  const captainName = captainTeam.players?.find(player => player.isCaptain)?.name || captainTeam.players?.[0]?.name || session?.teamName || 'Captain';
  return (
    <main className="container captain-dashboard-modern" data-testid="captain-dashboard-page">
      <div className="page-title captain-hero">
        <div className="captain-hero-copy">
          <span className="captain-hero-kicker">Captain Command Center</span>
          <h1>Welcome back, {captainName} 👋</h1>
          <p>{captainTeam.name} · {upcomingCaptainFixtures.length} upcoming · {completedCaptainFixtures.length} completed · {overdueFixtures.length} owner check(s)</p>
        </div>
        <div className="captain-hero-actions">
          <Link className="btn" to="/score">Enter score</Link>
          <Link className="btn ghost" to="/schedule">Open schedule</Link>
        </div>
      </div>
      <div className="captain-dashboard-quicknav" aria-label="Captain dashboard sections">
        <a href="#dash-snapshot">Snapshot</a>
        <a href="#dash-schedule">Matches</a>
        <a href="#dash-analytics">Analytics</a>
        <a href="#dash-checks">Checks</a>
        <a href="#dash-capacity">Capacity</a>
      </div>
      <div id="dash-snapshot">
        <CollapsibleDashboardSection title="Team Snapshot" description="Roster, budget, schedule, and risk at a glance." icon="⚡" badge={`${capacityRows.length} players`} defaultOpen testid="dashboard-snapshot-section">
          <TeamSnapshot team={captainTeam} upcomingCount={upcomingCaptainFixtures.length} completedCount={completedCaptainFixtures.length} capacityRows={capacityRows} />
        </CollapsibleDashboardSection>
      </div>
      <div id="dash-schedule">
        <CollapsibleDashboardSection title="Scheduled Matches" description="Submit lineups, track reveals, and review completed match details." icon="🎾" badge={`${upcomingCaptainFixtures.length} upcoming`} defaultOpen testid="dashboard-schedule-section">
          <CaptainScheduleList fixtures={upcomingCaptainFixtures} completedFixtures={completedCaptainFixtures} teams={teams} captainTeam={captainTeam} lineupSubmissions={lineupSubmissions} revealedLineups={revealedLineups} matches={matches} eligibilityRules={eligibilityRules} session={session} lastRefreshed={lastRefreshed} onRefresh={onRefresh} />
        </CollapsibleDashboardSection>
      </div>
      <div id="dash-analytics">
        <CaptainAiAnalytics team={captainTeam} teams={teams} upcomingFixtures={upcomingCaptainFixtures} upcomingCount={upcomingCaptainFixtures.length} completedCount={completedCaptainFixtures.length} capacityRows={capacityRows} overdueFixtures={overdueFixtures} />
      </div>
      <div id="dash-checks" className="captain-dashboard-two-col">
        <CollapsibleDashboardSection title="Owner Checks" description="Lineup and score-entry tasks needing attention." icon="✅" badge={`${overdueFixtures.length} overdue`} defaultOpen testid="dashboard-owner-checks-section"><OwnerGaps overdueFixtures={overdueFixtures} capacityRows={capacityRows} /></CollapsibleDashboardSection>
        <CollapsibleDashboardSection title="Danger Bells" description="Eligibility warnings before you lock players." icon="🚨" badge={`${capacityRows.filter(row => row.warnings.length).length} alerts`} testid="dashboard-danger-bells-section"><DangerBells rows={capacityRows} /></CollapsibleDashboardSection>
      </div>
      <div id="dash-capacity">
        <CollapsibleDashboardSection title="Captain Capacity" description="Full player usage and partner-limit reference." icon="📊" badge="Full table" testid="dashboard-capacity-section"><CaptainCapacityCard team={captainTeam} teams={teams} matches={matches} eligibilityRules={eligibilityRules} lineupSubmissions={lineupSubmissions} /></CollapsibleDashboardSection>
      </div>
    </main>
  );
}
