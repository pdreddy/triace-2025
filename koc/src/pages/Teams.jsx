import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TeamLogo from '../components/TeamLogo';

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
}

const GRAD_COLORS = {
  1: '#ef4444', 2: '#3b82f6', 3: '#10b981', 4: '#f59e0b',
  5: '#8b5cf6', 6: '#ec4899', 7: '#14b8a6', 8: '#6366f1',
  9: '#f97316', 10: '#0ea5e9', 11: '#84cc16', 12: '#a855f7',
  13: '#06b6d4', 14: '#facc15', 15: '#f43f5e', 16: '#475569',
};

function avgUtr(players) {
  const vals = (players || []).map(p => parseFloat(p.actualUtr || p.utr || '')).filter(v => !isNaN(v));
  if (!vals.length) return null;
  return (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2);
}

function PlayerList({ players }) {
  const navigate = useNavigate();
  return (
    <div className="tm-roster-list">
      {(players || []).map((p, i) => {
        const utr = p.actualUtr || p.utr || '';
        const isCaptain = i === 0 || p.isCaptain;
        return (
          <button
            key={i}
            type="button"
            className={`tm-player-row${isCaptain ? ' captain' : ''}`}
            onClick={() => navigate(`/players?p=${encodeURIComponent(p.name)}`)}
            data-testid={`team-player-${i}`}
          >
            <span className={`tm-player-avatar${isCaptain ? ' captain' : ''}`}>{initials(p.name)}</span>
            <span className="tm-player-name">{p.name}{isCaptain && <span className="tm-cap-tag">C</span>}</span>
            {utr && <span className="tm-player-utr">{utr}</span>}
            <span className="tm-player-chevron" aria-hidden="true">›</span>
          </button>
        );
      })}
    </div>
  );
}

function TeamCard({ t, isOpen, onToggle }) {
  const color = GRAD_COLORS[t.gradient || 1] || '#6366f1';
  const avg = useMemo(() => avgUtr(t.players), [t.players]);
  const count = (t.players || []).length;

  return (
    <div className="team-card tm-card" data-testid={`team-card-${t.abbreviation}`} style={{ '--team': color }}>
      <button
        type="button"
        className="tm-head"
        onClick={onToggle}
        data-testid={`team-toggle-${t.abbreviation}`}
        aria-expanded={isOpen}
      >
        <span className="tm-logo"><TeamLogo team={t} size={48} /></span>
        <span className="tm-head-copy">
          <span className="tm-name">{t.name}</span>
          {t.captain && <span className="tm-captain">Captain · {t.captain}</span>}
        </span>
        <span className="tm-head-side">
          <span className="tm-abbr">{t.abbreviation}</span>
          <span className="tm-count">{count} players</span>
        </span>
        <span className={`tm-caret${isOpen ? ' open' : ''}`} aria-hidden="true">⌄</span>
      </button>

      <div className="tm-chips">
        <span className="tm-chip accent">Group {t.group || 'A'}</span>
        {avg && <span className="tm-chip">Avg UTR {avg}</span>}
        <span className="tm-chip subtle">{isOpen ? 'Roster expanded' : 'Tap to view roster'}</span>
      </div>

      {isOpen && (
        <div className="tm-roster">
          <PlayerList players={t.players} />
        </div>
      )}
    </div>
  );
}

function RosterTable({ teams }) {
  const rows = useMemo(() => {
    const flat = [];
    teams.forEach(t => {
      const color = GRAD_COLORS[t.gradient || 1] || '#6366f1';
      (t.players || []).forEach((p, i) => {
        const utrRaw = p.actualUtr || p.utr || '';
        const utrValue = parseFloat(utrRaw);
        flat.push({
          key: `${t.id}-${i}`,
          teamId: t.id,
          teamAbbr: t.abbreviation,
          teamName: t.name,
          teamColor: color,
          player: p.name,
          isCaptain: i === 0 || p.isCaptain,
          utrRaw,
          utrValue: Number.isFinite(utrValue) ? utrValue : null
        });
      });
    });
    return flat.sort((a, b) => (b.utrValue ?? -1) - (a.utrValue ?? -1) || a.player.localeCompare(b.player));
  }, [teams]);

  return (
    <div className="table-wrap">
      <table className="std tm-roster-table" data-testid="teams-roster-table">
        <thead>
          <tr>
            <th>Team</th>
            <th>Player</th>
            <th>UTR</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan="3" className="center muted">No players match your search</td></tr>}
          {rows.map(r => (
            <tr key={r.key} data-testid={`roster-row-${r.key}`}>
              <td data-label="Team" className="tm-roster-team-cell" style={{ '--team': r.teamColor }}>
                <span className="tm-roster-team-dot" aria-hidden="true" />
                <span className="tag">{r.teamAbbr}</span>
              </td>
              <td data-label="Player" className="tm-roster-player-cell">
                {r.player}{r.isCaptain && <span className="tm-cap-tag">C</span>}
              </td>
              <td data-label="UTR"><strong className="tm-roster-utr">{r.utrRaw || '—'}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupSection({ label, teams, open, onToggle, testid }) {
  return (
    <section className={`tm-group group-${label.toLowerCase()}`} data-testid={testid}>
      <div className="tm-group-head">
        <span className="tm-group-badge">{label}</span>
        <div className="tm-group-copy">
          <span className="tm-group-title">Group {label}</span>
          <span className="tm-group-sub">{teams.length} teams competing</span>
        </div>
      </div>
      <div className="tm-group-cards">
        {teams.map(t => (
          <TeamCard key={t.id} t={t} isOpen={open[t.id] === undefined ? false : open[t.id]} onToggle={() => onToggle(t.id)} />
        ))}
      </div>
    </section>
  );
}

function groupAvg(teams) {
  const values = teams.map(t => Number(avgUtr(t.players))).filter(v => Number.isFinite(v));
  if (!values.length) return '—';
  return (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2);
}

export default function Teams({ teams, loaded }) {
  const [open, setOpen] = useState({});
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('cards');
  const list = useMemo(() => Object.values(teams || {}).sort((a, b) => (a.gradient || 0) - (b.gradient || 0)), [teams]);
  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(t => {
      const haystack = [t.name, t.abbreviation, t.captain, ...(t.players || []).map(p => p.name)].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [list, query]);
  const groupA = useMemo(() => filteredList.filter(t => (t.group || 'A') === 'A'), [filteredList]);
  const groupB = useMemo(() => filteredList.filter(t => t.group === 'B'), [filteredList]);
  const allPlayers = useMemo(() => list.reduce((sum, t) => sum + (t.players || []).length, 0), [list]);

  if (!loaded) {
    return (
      <main className="container teams-page-shell">
        <div className="page-title"><h1>Tournament Teams</h1><p>Loading teams…</p></div>
      </main>
    );
  }

  const toggle = (id) => setOpen(o => ({ ...o, [id]: !(o[id] === undefined ? false : o[id]) }));
  const expandAll = (teamsList) => setOpen(o => { const n = { ...o }; teamsList.forEach(t => { n[t.id] = true; }); return n; });
  const collapseAll = (teamsList) => setOpen(o => { const n = { ...o }; teamsList.forEach(t => { n[t.id] = false; }); return n; });

  return (
    <main className="container teams-page-shell" data-testid="teams-page">
      <header className="page-title tm-hero">
        <div className="tm-hero-copy">
          <span className="tm-hero-kicker">Tournament roster</span>
          <h1>Tournament Teams</h1>
          <p>{list.length} teams · {allPlayers} players · search teams, captains, or roster names</p>
        </div>
        <div className="tm-hero-meta" aria-label="Tournament roster summary">
          <span className="tm-hero-chip"><strong>{list.length}</strong> teams</span>
          <span className="tm-hero-chip"><strong>{allPlayers}</strong> players</span>
          <span className="tm-hero-chip"><strong>{groupAvg(list)}</strong> avg UTR</span>
        </div>
      </header>

      <div className="tm-toolbar tm-toolbar-redesign">
        <label className="tm-search">
          <span>Search roster</span>
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Team, captain, or player…"
            data-testid="teams-search"
          />
        </label>
        <div className="tm-toolbar-actions">
          {viewMode === 'cards' && (
            <>
              <button className="btn ghost small" onClick={() => expandAll(filteredList)}>Expand shown</button>
              <button className="btn ghost small" onClick={() => collapseAll(filteredList)}>Collapse shown</button>
            </>
          )}
        </div>
      </div>

      <div className="tabs teams-view-tabs" role="tablist" aria-label="Teams view">
        <button type="button" className={`tab ${viewMode === 'cards' ? 'active' : ''}`} onClick={() => setViewMode('cards')} data-testid="teams-view-cards">Team Cards</button>
        <button type="button" className={`tab ${viewMode === 'table' ? 'active' : ''}`} onClick={() => setViewMode('table')} data-testid="teams-view-table">Compact Roster Table</button>
      </div>

      <section className="tm-stats-strip" aria-label="Team group stats">
        <div><span>Group A</span><strong>{groupA.length}</strong><small>Avg UTR {groupAvg(groupA)}</small></div>
        <div><span>Group B</span><strong>{groupB.length}</strong><small>Avg UTR {groupAvg(groupB)}</small></div>
        <div><span>Showing</span><strong>{filteredList.length}</strong><small>{query ? 'matched teams' : 'all teams'}</small></div>
      </section>

      {viewMode === 'cards' ? (
        <div className="tm-groups">
          <GroupSection label="A" teams={groupA} open={open} onToggle={toggle} testid="teams-list-a" />
          <GroupSection label="B" teams={groupB} open={open} onToggle={toggle} testid="teams-list-b" />
        </div>
      ) : (
        <RosterTable teams={filteredList} />
      )}
    </main>
  );
}
