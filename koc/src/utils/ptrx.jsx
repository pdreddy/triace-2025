// Canonical PTRX (PPRC Tennis Rating Index) — a UTR/USTA-flavored engine.
//
// ONE definition of PTRX is shared by every view (Player Home, League Players,
// Rankings, Best Performers) so the same player always shows the same number
// for the same approved-results snapshot.
//
// How it works (UTR-style):
//   • Margin-aware   — each court uses the game-win SHARE (games won / played),
//                      not just win/loss, so a 6-1 win counts more than 7-6.
//   • Opponent-adjusted — the "match rating" for a court is anchored to the
//                      opponent's rating ± a margin span: rr = oppUTR + SPAN·(2·share−1).
//   • Recency-weighted — recent matches count more (exponential half-life).
//   • Reliability-blended — few games ⇒ stay near the seed UTR; many games ⇒
//                      trust the on-court performance rating (like UTR reliability).
//
// The engine also yields per-discipline ratings (singles/doubles) and a
// consistency score, which power the Best Performers dashboard.

import { lineWinnerSide } from './matchTeams';

export const PTRX_MIN = 1;
export const PTRX_MAX = 16.5;

const SPAN = 2.0;              // game-margin → rating points (blowout ≈ ±SPAN vs opp)
const HALF_LIFE_DAYS = 60;    // recency half-life
const G0 = 20;                // games for ~50% reliability (~3 match days)
const DAY_MS = 24 * 60 * 60 * 1000;

const toNum = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const clampRating = (v) => Number(Math.min(PTRX_MAX, Math.max(PTRX_MIN, v)).toFixed(2));
const norm = (s) => String(s || '').toLowerCase().trim();

// Build the name → seed-rating (UTR) lookup, from the teams roster.
export function buildRatingByName(teams) {
  const map = {};
  Object.values(teams || {}).forEach((t) => {
    (t.players || []).forEach((p) => {
      const v = toNum(p?.actualUtr ?? p?.utr ?? p?.singlesUtr);
      if (v != null && p?.name) map[norm(p.name)] = v;
    });
  });
  return map;
}

// Confidence-weighted win-rate PTRX — the fallback when a court's opponent
// rating is unknown AND we have no game data (kept for parity / sample data).
export function computePTRXWinRate(seedRating, wins, losses) {
  const rating = toNum(seedRating);
  if (rating == null) return null;
  const n = (wins || 0) + (losses || 0);
  if (n === 0) return Number(rating.toFixed(2));
  const winRate = wins / n;
  const swing = (winRate - 0.5) * 2 * 0.9;
  const confidence = n / (n + 4);
  return clampRating(rating + swing * confidence);
}

// Collect per-court rating samples for a player from the match history.
// discipline: 'all' | 'singles' | 'doubles'. When the opponent's UTR is unknown,
// the player's own seed is used as a neutral anchor so margin still informs.
function collectSamples({ name, seedRating, matches, ratingByName, discipline = 'all', now = Date.now() }) {
  const nm = norm(name);
  const seed = toNum(seedRating);
  const samples = [];
  if (!nm) return samples;
  (matches || []).forEach((m) => {
    (m.lines || []).forEach((line) => {
      const singles = line.type === 'singles';
      if (discipline === 'singles' && !singles) return;
      if (discipline === 'doubles' && singles) return;
      const t1 = (line.players?.team1 || []).map(norm);
      const t2 = (line.players?.team2 || []).map(norm);
      const inT1 = t1.includes(nm);
      const inT2 = t2.includes(nm);
      if (!inT1 && !inT2) return;
      const side = inT1 ? 1 : 2;
      const winner = lineWinnerSide(line, m);
      if (!winner) return;
      const won = winner === side;
      const gf = Number(inT1 ? line.g1 : line.g2) || 0;
      const ga = Number(inT1 ? line.g2 : line.g1) || 0;
      const played = gf + ga;
      const share = played > 0 ? gf / played : (won ? 1 : 0);
      const oppNames = inT1 ? t2 : t1;
      const oppRatings = oppNames.map((o) => ratingByName?.[o]).filter((v) => Number.isFinite(v));
      const oppUTR = oppRatings.length ? oppRatings.reduce((a, b) => a + b, 0) / oppRatings.length : (seed ?? null);
      if (oppUTR == null) return; // no anchor at all → skip (win-rate fallback covers it)
      const rr = oppUTR + SPAN * (2 * share - 1); // court "match rating"
      const ageDays = m.ts ? Math.max(0, (now - m.ts) / DAY_MS) : 0;
      const recency = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
      const weight = recency * Math.max(1, played);
      samples.push({ rr, weight, share, won, oppUTR, singles, ts: m.ts || 0 });
    });
  });
  return samples;
}

// Full rating breakdown for one player + discipline.
export function computePlayerRating({ name, seedRating, matches, ratingByName, discipline = 'all', now = Date.now() }) {
  const seed = toNum(seedRating);
  const samples = collectSamples({ name, seedRating, matches, ratingByName, discipline, now });

  if (!samples.length) {
    // No opponent-anchored courts — fall back to win-rate over the discipline.
    const wl = disciplineWinLoss({ name, matches, discipline });
    const rating = seed != null ? computePTRXWinRate(seed, wl.wins, wl.losses) : null;
    return {
      rating, seed, reliability: 0, consistency: null,
      wins: wl.wins, losses: wl.losses, games: wl.wins + wl.losses,
      delta: rating != null && seed != null ? Number((rating - seed).toFixed(2)) : 0,
      upset: 0, samples: 0
    };
  }

  // courts is the count of opponent-anchored courts played (reliability sample).
  const courts = samples.length;
  const wSum = samples.reduce((a, s) => a + s.weight, 0) || 1;
  const performance = samples.reduce((a, s) => a + s.rr * s.weight, 0) / wSum;
  const reliability = courts / (courts + G0 / 6); // ~6 courts ⇒ ~0.6 reliable

  const base = seed != null ? seed : performance;
  const rating = clampRating(base * (1 - reliability) + performance * reliability);

  // Consistency: weighted stdev of court match-ratings, mapped to 0..100.
  const variance = samples.reduce((a, s) => a + s.weight * Math.pow(s.rr - performance, 2), 0) / wSum;
  const consistency = Math.max(0, Math.min(100, Math.round(100 - Math.sqrt(variance) * 45)));

  // Upset value: sum of (oppUTR − seed) over WON courts vs stronger opponents.
  const upset = samples.reduce((a, s) => a + ((s.won && seed != null && s.oppUTR > seed) ? (s.oppUTR - seed) : 0), 0);
  const wins = samples.filter((s) => s.won).length;

  return {
    rating, seed, reliability: Number(reliability.toFixed(2)), consistency,
    wins, losses: courts - wins, games: courts, samples: courts,
    delta: seed != null ? Number((rating - seed).toFixed(2)) : 0,
    upset: Number(upset.toFixed(2))
  };
}

// Plain win/loss tally for a discipline (used by the win-rate fallback).
function disciplineWinLoss({ name, matches, discipline }) {
  const nm = norm(name);
  let wins = 0, losses = 0;
  (matches || []).forEach((m) => (m.lines || []).forEach((line) => {
    const singles = line.type === 'singles';
    if (discipline === 'singles' && !singles) return;
    if (discipline === 'doubles' && singles) return;
    const t1 = (line.players?.team1 || []).map(norm);
    const t2 = (line.players?.team2 || []).map(norm);
    const inT1 = t1.includes(nm); const inT2 = t2.includes(nm);
    if (!inT1 && !inT2) return;
    const winner = lineWinnerSide(line, m); if (!winner) return;
    (winner === (inT1 ? 1 : 2)) ? (wins += 1) : (losses += 1);
  }));
  return { wins, losses };
}

// Tight-court record: win/loss tally restricted to courts decided by <=2 games,
// regardless of discipline or opponent rating — used for the "Clutch" flavor.
function clutchRecord(name, matches) {
  const nm = norm(name);
  let wins = 0, losses = 0;
  (matches || []).forEach((m) => (m.lines || []).forEach((line) => {
    const t1 = (line.players?.team1 || []).map(norm);
    const t2 = (line.players?.team2 || []).map(norm);
    const inT1 = t1.includes(nm); const inT2 = t2.includes(nm);
    if (!inT1 && !inT2) return;
    const winner = lineWinnerSide(line, m); if (!winner) return;
    const margin = Math.abs((Number(line.g1) || 0) - (Number(line.g2) || 0));
    if (margin > 2) return;
    (winner === (inT1 ? 1 : 2)) ? (wins += 1) : (losses += 1);
  }));
  return { wins, losses, total: wins + losses };
}

// The single canonical PTRX (overall discipline). Backward-compatible signature.
export function computePTRX({ name, seedRating, wins, losses, matches, ratingByName }) {
  const r = computePlayerRating({ name, seedRating, matches, ratingByName, discipline: 'all' });
  if (r.rating != null) return r.rating;
  return computePTRXWinRate(seedRating, wins, losses);
}

/* ── Best Performers dashboard ──────────────────────────────────────────
   Ranks every rostered player across several "flavors" from one shared engine.
   Returns { singles, doubles, consistent, improved, giantKiller, form } where
   each is an array of leader rows (already sorted, top N). */
export function buildPerformerFlavors(teams, matches, { limit = 5, minGames = 3 } = {}) {
  const ratingByName = buildRatingByName(teams);
  const now = Date.now();
  const roster = [];
  Object.values(teams || {}).forEach((t) => {
    (t.players || []).forEach((p) => {
      if (!p?.name) return;
      roster.push({ name: p.name, teamName: t.name, teamId: t.id, seed: toNum(p?.actualUtr ?? p?.utr ?? p?.singlesUtr ?? p?.rating) });
    });
  });

  const rows = roster.map((p) => {
    const all = computePlayerRating({ name: p.name, seedRating: p.seed, matches, ratingByName, discipline: 'all', now });
    const singles = computePlayerRating({ name: p.name, seedRating: p.seed, matches, ratingByName, discipline: 'singles', now });
    const doubles = computePlayerRating({ name: p.name, seedRating: p.seed, matches, ratingByName, discipline: 'doubles', now });
    const form = recentForm(p.name, matches, 6);
    const clutch = clutchRecord(p.name, matches);
    return { ...p, all, singles, doubles, form, clutch };
  });

  const winPct = (r) => (r.games ? Math.round((r.wins / r.games) * 100) : 0);
  const has = (r, n) => r && r.games >= n;

  const flavor = (pick, sortFn, note, extraFilter = () => true, minGamesOverride = minGames) => rows
    .filter((r) => has(pick(r), minGamesOverride) && extraFilter(pick(r)))
    .sort(sortFn)
    .slice(0, limit)
    .map((r) => {
      const d = pick(r);
      return {
        name: r.name, teamName: r.teamName, rating: d.rating,
        wins: d.wins, losses: d.losses, winPct: winPct(d), courts: d.games,
        consistency: d.consistency, delta: d.delta, upset: d.upset,
        streak: r.form.streak, note
      };
    });

  // "Most Consistent" is a strength badge, not a raw low-variance stat — a
  // player who reliably loses by the same margin every time has low variance
  // too, and without this floor they were outranking players who reliably WIN.
  const steadyWinner = (d) => winPct(d) >= 50;

  // Singles is hard-capped at 2 match days per player league-wide, so the
  // default minGames (3) is structurally unreachable there — nobody can ever
  // qualify and the card stays permanently empty. 1 is the real usable floor.
  const SINGLES_MIN_GAMES = 1;

  return {
    singles: flavor((r) => r.singles, (a, b) => (b.singles.rating || 0) - (a.singles.rating || 0) || winPct(b.singles) - winPct(a.singles), 'Singles rating', () => true, SINGLES_MIN_GAMES),
    doubles: flavor((r) => r.doubles, (a, b) => (b.doubles.rating || 0) - (a.doubles.rating || 0) || winPct(b.doubles) - winPct(a.doubles), 'Doubles rating'),
    consistent: flavor((r) => r.all, (a, b) => (b.all.consistency || 0) - (a.all.consistency || 0) || winPct(b.all) - winPct(a.all), 'Consistency', steadyWinner),
    improved: flavor((r) => r.all, (a, b) => (b.all.delta || 0) - (a.all.delta || 0), 'Rise vs seed'),
    giantKiller: flavor((r) => r.all, (a, b) => (b.all.upset || 0) - (a.all.upset || 0), 'Beat stronger'),
    ironman: flavor((r) => r.all, (a, b) => (b.all.games || 0) - (a.all.games || 0) || winPct(b.all) - winPct(a.all), 'Most active'),
    cooling: flavor((r) => r.all, (a, b) => (a.all.delta || 0) - (b.all.delta || 0), 'Below seed UTR', (d) => (d.delta || 0) < 0),
    form: rows
      .filter((r) => r.form.count >= minGames)
      .sort((a, b) => b.form.streak - a.form.streak || b.form.recentPct - a.form.recentPct)
      .slice(0, limit)
      .map((r) => ({ name: r.name, teamName: r.teamName, rating: r.all.rating, streak: r.form.streak, winPct: r.form.recentPct, wins: r.all.wins, losses: r.all.losses, note: 'Current form' })),
    clutch: rows
      .filter((r) => r.clutch.total >= minGames)
      .sort((a, b) => (b.clutch.wins / b.clutch.total) - (a.clutch.wins / a.clutch.total) || b.clutch.total - a.clutch.total)
      .slice(0, limit)
      .map((r) => ({
        name: r.name, teamName: r.teamName, rating: r.all.rating,
        wins: r.clutch.wins, losses: r.clutch.losses,
        winPct: Math.round((r.clutch.wins / r.clutch.total) * 100),
        courts: r.clutch.total, note: 'Clutch record'
      }))
  };
}

// Recent form: current win streak (+/-) and last-N win %.
function recentForm(name, matches, n = 6) {
  const nm = norm(name);
  const results = [];
  (matches || []).forEach((m) => (m.lines || []).forEach((line) => {
    const t1 = (line.players?.team1 || []).map(norm);
    const t2 = (line.players?.team2 || []).map(norm);
    const inT1 = t1.includes(nm); const inT2 = t2.includes(nm);
    if (!inT1 && !inT2) return;
    const winner = lineWinnerSide(line, m); if (!winner) return;
    results.push({ won: winner === (inT1 ? 1 : 2), ts: m.ts || 0 });
  }));
  results.sort((a, b) => (b.ts || 0) - (a.ts || 0)); // most recent first
  let streak = 0;
  if (results.length) {
    const dir = results[0].won;
    for (const r of results) { if (r.won === dir) streak += 1; else break; }
    if (!dir) streak = -streak;
  }
  const recent = results.slice(0, n);
  const recentWins = recent.filter((r) => r.won).length;
  return { streak, count: results.length, recentPct: recent.length ? Math.round((recentWins / recent.length) * 100) : 0 };
}
