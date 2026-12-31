// Firebase (pprcMaster + pprcClubs) -> rows for db/postgres/schema.sql. Pure: no network, no database.
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = v => (Number.isInteger(v) ? v : null);
const iso = ts => (num(ts) === null ? null : new Date(ts).toISOString());
const yearOf = code => (/^y(\d{4})$/.exec(code) || [])[1] ? Number(/^y(\d{4})$/.exec(code)[1]) : null;
const titled = s => s.charAt(0).toUpperCase() + s.slice(1);

export function transform({ pprcMaster = {}, pprcClubs = {} }) {
  const out = { clubs: [], seasons: [], players: [], teams: [], team_members: [], matches: [], match_courts: [], court_players: [], rating_changes: [], player_season_stats: [], rating_algorithm: [] };
  const seasonIds = new Set();

  for (const [clubId, club] of Object.entries(pprcClubs)) {
    out.clubs.push({ id: clubId, name: club.meta?.name || titled(clubId) });
    for (const [code, season] of Object.entries(club.seasons || {})) {
      const id = `${clubId}-${code}`; seasonIds.add(id);
      const matches = Object.entries(season.matches || {});
      const firstTs = matches.map(([, m]) => num(m.ts)).filter(v => v !== null).sort((a, b) => a - b)[0];
      out.seasons.push({ id, club_id: clubId, code, label: season.meta?.label || code, year: yearOf(code) ?? (firstTs ? new Date(firstTs).getUTCFullYear() : null) });
      for (const [teamKey, t] of Object.entries(season.teams || {})) {
        const teamId = `${id}:${teamKey}`;
        out.teams.push({ id: teamId, season_id: id, team_key: teamKey, name: t.name || teamKey, abbreviation: t.abbreviation ?? null, grp: t.group ?? null, captain_id: t.captain ?? null });
        for (const playerId of new Set(t.players || [])) out.team_members.push({ team_id: teamId, player_id: playerId });
      }
      for (const [key, m] of matches) {
        const matchId = m.id || key;
        out.matches.push({ id: matchId, season_id: id, stage: m.stage ?? null, home_name: m.home?.name ?? null, away_name: m.away?.name ?? null, home_team_key: m.home?.teamId ?? null, away_team_key: m.away?.teamId ?? null, played_at: iso(m.ts), source: m.source ?? null, raw: m });
        (m.courts || []).forEach((c, idx) => {
          out.match_courts.push({ match_id: matchId, idx, label: c.label ?? null, type: c.type ?? null, home_games: int(c.homeGames), away_games: int(c.awayGames), score: c.score ?? null, winner: c.winner ?? null });
          for (const side of ['home', 'away']) for (const playerId of new Set(c[side] || [])) out.court_players.push({ match_id: matchId, court_idx: idx, side, player_id: playerId });
        });
      }
    }
  }

  const { players = {}, ratings = {}, ratingHistory = {}, playerList = {}, meta } = pprcMaster;
  for (const id of new Set([...Object.keys(players), ...Object.keys(ratings), ...Object.keys(playerList)])) {
    const p = players[id] || {}, r = ratings[id] || {}, l = playerList[id] || {};
    out.players.push({
      id, name: p.name || l.name || id, name_key: p.nameKey ?? null, seed_source: p.seedSource ?? null,
      clubs: Object.keys(p.clubs || {}).length ? Object.keys(p.clubs) : (l.clubs || []),
      singles: num(r.singles ?? l.singles), doubles: num(r.doubles ?? l.doubles), overall: num(r.overall ?? l.overall),
      singles_courts: int(r.played?.singles), doubles_courts: int(r.played?.doubles), wins: int(r.wins), losses: int(r.losses), last_played: iso(r.lastPlayed),
      seed_singles: num(r.seed?.singles), seed_doubles: num(r.seed?.doubles), utr_singles: num(l.utr?.singles), utr_doubles: num(l.utr?.doubles)
    });
    for (const s of Object.values(r.seasons || {})) {
      const seasonId = `${s.club}-${s.season}`;
      if (seasonIds.has(seasonId)) out.player_season_stats.push({ player_id: id, season_id: seasonId, courts: int(s.courts), wins: int(s.wins), losses: int(s.losses) });
    }
  }
  for (const [playerId, years] of Object.entries(ratingHistory)) for (const entries of Object.values(years)) for (const [entryKey, e] of Object.entries(entries)) {
    const seasonId = `${e.club}-${e.season}`;
    out.rating_changes.push({ player_id: playerId, entry_key: entryKey, season_id: seasonIds.has(seasonId) ? seasonId : null, match_id: e.matchId ?? null, court_label: e.court ?? null, court_type: e.type ?? null, won: typeof e.won === 'boolean' ? e.won : null, played_on: e.date ?? null, rating_after: num(e.after), change: num(e.change), overall_after: num(e.overall), score: e.score ?? null, games: e.games ?? null, detail: e });
  }
  if (meta?.algorithm) out.rating_algorithm.push({ id: 1, version: int(meta.algorithm.version), params: meta.algorithm, built_from: meta.builtFrom || [] });
  return out;
}

// Lossless copy: one row per child of each top-level key ('/koc_s3/matches'), so nothing Firebase held is dropped.
export function rawNodes(source, tree) {
  const nodes = [];
  for (const [root, value] of Object.entries(tree)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) for (const [child, v] of Object.entries(value)) nodes.push({ source, path: `/${root}/${child}`, value: v });
    else nodes.push({ source, path: `/${root}`, value });
  }
  return nodes;
}

// The roots of a console export of multiclub-890ea that are kept as raw JSON: pprcMaster and pprcClubs are replaced by the freshly
// built ones, and clubs/koc (live KOC data) is dropped here and never written anywhere.
export function extraRoots(multiclubExport) {
  const roots = {};
  for (const [root, value] of Object.entries(multiclubExport || {})) {
    if (root === 'pprcMaster' || root === 'pprcClubs') continue;
    if (root === 'clubs' && value && typeof value === 'object') { const { koc, ...rest } = value; if (Object.keys(rest).length) roots.clubs = rest; continue; }
    roots[root] = value;
  }
  return roots;
}

// The PPRC builder reads one KOC export. KOC 3 is live in po-bid and may be stale in koc2-20fb8, so koc_s3 comes from whichever has more matches.
export function builderInput(koc2, pobid) {
  const count = d => Object.keys(d?.koc_s3?.matches || {}).length;
  return pobid && count(pobid) > count(koc2) ? { ...koc2, koc_s3: pobid.koc_s3 } : koc2;
}
