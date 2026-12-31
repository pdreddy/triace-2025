import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { transform } from '../../scripts/postgres/transform.mjs';
import { loadAll, verify } from '../../scripts/postgres/load.mjs';

// A small Firebase tree shaped like the live pprcMaster / pprcClubs: two clubs, three seasons, one match with a singles and a doubles court.
const match = (id, ts, home, away) => ({ id, club: 'koc', season: 's3', stage: 'rr', ts, home: { name: 'Rudra Racquets', teamId: 'team1' }, away: { name: 'Court Conquerors', teamId: 'team9' }, source: { path: 'koc_s3/matches' },
  courts: [{ label: 'Singles', type: 'singles', home: [home], away: [away], homeGames: 8, awayGames: 3, score: '8-3', winner: 'home' },
           { label: 'Doubles 1', type: 'doubles', home: [home, 'p_c'], away: [away, 'p_d'], homeGames: 4, awayGames: 8, score: '4-8', winner: 'away' }] });
const tree = () => ({
  pprcClubs: {
    koc: { meta: { name: 'KOC' }, seasons: {
      s2: { meta: { label: 'Season 2' }, matches: { m0: { id: 'koc-s2--m0', ts: Date.UTC(2025, 5, 1), courts: [] } } },
      s3: { meta: { label: 'Season 3' }, teams: { team1: { name: 'Rudra Racquets', abbreviation: 'RR', group: 'A', captain: 'p_a', players: ['p_a', 'p_c'] } },
            matches: { k1: match('koc-s3--m1', Date.UTC(2026, 1, 1), 'p_a', 'p_b') } } } },
    ladder: { seasons: { y2026: { meta: { label: 'Ladder 2026' }, matches: {} } } }
  },
  pprcMaster: {
    meta: { algorithm: { version: 2, damping: 0.5 }, builtFrom: ['KOC2DB'] },
    players: { p_a: { name: 'A One', nameKey: 'a one', clubs: { koc: true }, seedSource: 'utr' } },
    ratings: { p_a: { singles: 4.2, doubles: 4.0, overall: 4.1, played: { singles: 6, doubles: 2 }, wins: 7, losses: 1, lastPlayed: Date.UTC(2026, 1, 1), seed: { singles: 3.5, doubles: 3.5 }, seasons: { koc_s3: { club: 'koc', season: 's3', courts: 8, wins: 7, losses: 1 } } } },
    playerList: { p_a: { name: 'A One', clubs: ['koc'], utr: { singles: 4.0, doubles: 3.9 } }, p_b: { name: 'B Two', clubs: ['koc'], overall: 3.2 }, p_c: { name: 'C Three', clubs: ['koc'] }, p_d: { name: 'D Four', clubs: ['koc'] } },
    ratingHistory: { p_a: { 2026: {
      'koc-s3--m1_000': { club: 'koc', season: 's3', matchId: 'koc-s3--m1', type: 'singles', court: 'Singles', won: true, date: '2026-02-01', after: 4.1, change: 0.1, overall: 4.0, score: '8-3' },
      'koc-s3--m1_001': { club: 'koc', season: 's3', matchId: 'koc-s3--m1', type: 'singles', court: 'Singles', won: true, date: '2026-02-08', after: 4.2, change: 0.1, overall: 4.1, score: '8-1' },
      'koc-s3--m1_002': { club: 'koc', season: 's3', matchId: 'koc-s3--m1', type: 'doubles', court: 'Doubles 1', won: false, date: '2026-02-08', after: 4.0, change: 0, overall: 4.1, score: '4-8' } } } }
  }
});

test('transform: seasons are per club, matches carry their courts and players', () => {
  const r = transform(tree());
  assert.deepEqual(r.seasons.map(s => s.id), ['koc-s2', 'koc-s3', 'ladder-y2026']);
  assert.equal(r.seasons.find(s => s.id === 'ladder-y2026').year, 2026);
  assert.equal(r.seasons.find(s => s.id === 'koc-s2').year, 2025);
  assert.equal(r.matches.length, 2); assert.equal(r.match_courts.length, 2);
  assert.equal(r.court_players.length, 6);
  assert.deepEqual(r.teams.map(t => t.id), ['koc-s3:team1']); assert.equal(r.team_members.length, 2);
  assert.equal(r.players.length, 4);
  assert.equal(r.players.find(p => p.id === 'p_a').utr_singles, 4);
  assert.equal(r.player_season_stats.length, 1);
});

test('the schema and loader run on real Postgres, are repeatable, and the counts check out', async () => {
  const db = new PGlite(), rows = transform(tree());
  await loadAll(db, { rows, raw: [{ source: 'po-bid', path: '/koc_s3/teams', value: { team1: { name: 'RR' } } }] });
  assert.deepEqual(await verify(db, rows), []);
  await loadAll(db, { rows, raw: [{ source: 'po-bid', path: '/koc_s3/teams', value: { team1: { name: 'RR' } } }] });   // a second run replaces, it does not double
  assert.deepEqual(await verify(db, rows), []);
  assert.equal((await db.query('select count(*)::int n from raw.firebase_nodes')).rows[0].n, 1);
  const q = async sql => (await db.query(sql)).rows;
  assert.deepEqual(await q("select label, n from (select s.label, count(m.id)::int n from seasons s left join matches m on m.season_id = s.id group by s.label) x order by label"), [{ label: 'Ladder 2026', n: 0 }, { label: 'Season 2', n: 1 }, { label: 'Season 3', n: 1 }]);
  assert.deepEqual(await q("select court_type, as_of::text, rating_after::float r from season_end_ratings where player_id = 'p_a' order by court_type"), [{ court_type: 'doubles', as_of: '2026-02-08', r: 4 }, { court_type: 'singles', as_of: '2026-02-08', r: 4.2 }]);   // the season-end view takes the last change of each type
  assert.deepEqual(await q("select raw->>'id' id from matches where id = 'koc-s3--m1'"), [{ id: 'koc-s3--m1' }]);   // the match is kept exactly as Firebase had it
});

test('verify reports a player id on a court that is not in the player list', async () => {
  const db = new PGlite(), t = tree(); t.pprcClubs.koc.seasons.s3.matches.k1.courts[0].home = ['p_ghost'];
  const rows = transform(t); await loadAll(db, { rows });
  assert.match((await verify(db, rows)).join(), /player ids on courts are not in players/);
});

test('a failed load leaves the database as it was', async () => {
  const db = new PGlite(), rows = transform(tree()); await loadAll(db, { rows });
  const bad = { ...rows, matches: [{ id: 'x', season_id: 'no-such-season', raw: {} }] };
  await assert.rejects(loadAll(db, { rows: bad }));
  assert.equal((await db.query('select count(*)::int n from matches')).rows[0].n, 2);
});

test('the export can never read clubs/koc, and the migrate script covers all three Firebase projects', async () => {
  const fs = await import('node:fs'), exp = fs.readFileSync(new URL('../../scripts/postgres/export.mjs', import.meta.url), 'utf8');
  assert.match(exp, /forbidden = p => \/\^\\\/\?clubs\\\/koc/);
  assert.match(exp, /if \(forbidden\(p\)\) throw/);
  assert.match(exp, /if \(!forbidden\(`clubs\/\$\{club\}`\)\)/);
  const sh = fs.readFileSync(new URL('../../migrate-postgres.sh', import.meta.url), 'utf8');
  for (const id of ['multiclub-890ea', 'po-bid', 'koc2-20fb8']) assert.ok(sh.includes(`export_one`) && sh.includes(id), id);
});

test('every table has row-level security on and no policies, and the view respects it (nothing is readable through Supabase\'s public API)', async () => {
  const db = new PGlite(); await loadAll(db, { rows: transform(tree()) });
  const off = (await db.query("select schemaname || '.' || tablename t from pg_tables where schemaname in ('public','raw') and not rowsecurity")).rows;
  assert.deepEqual(off, []);
  assert.equal((await db.query("select count(*)::int n from pg_policies where schemaname in ('public','raw')")).rows[0].n, 0);
  assert.match((await db.query("select reloptions::text o from pg_class where relname = 'season_end_ratings'")).rows[0].o, /security_invoker=true/);
});

test('migrate-postgres.sh keeps the connection string private and offers the whole run as one command', async () => {
  const sh = (await import('node:fs')).readFileSync(new URL('../../migrate-postgres.sh', import.meta.url), 'utf8');
  assert.match(sh, /read -rs DATABASE_URL/);                     // hidden input
  assert.match(sh, /umask 077; printf '%s' "\$DATABASE_URL" > "\$URL_FILE"/);   // owner-only file
  assert.match(sh, /URL_FILE="\$HOME\/\.pprc-database-url"/);    // outside the repo
  assert.match(sh, /--refresh\) REFRESH=1/);
});

test('extraRoots keeps raw roots, replaces the PPRC trees and drops clubs/koc entirely', async () => {
  const { extraRoots } = await import('../../scripts/postgres/transform.mjs');
  const roots = extraRoots({ pprcMaster: { a: 1 }, pprcClubs: { b: 2 }, ladder: { s: 1 }, clubs: { koc: { secret: 1 }, triace: { x: 1 } }, accounts: { u: 1 } });
  assert.deepEqual(roots, { ladder: { s: 1 }, clubs: { triace: { x: 1 } }, accounts: { u: 1 } });
  assert.deepEqual(extraRoots({ clubs: { koc: { secret: 1 } } }), {});
  assert.ok(!JSON.stringify(roots).includes('secret'));
});

test('from-exports builds the PPRC data from a console export and the migration loads Ladder 2026 as a season (no key, no network)', async () => {
  const { execFileSync } = await import('node:child_process'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-exports-')), out = path.join(dir, 'out'), repo = new URL('../../', import.meta.url).pathname;
  fs.writeFileSync(path.join(dir, 'koc2-20fb8-default-rtdb-export.json'), JSON.stringify({ KOC2DB: {}, koc_s3: { matches: {} } }));
  fs.writeFileSync(path.join(dir, 'multiclub-890ea-default-rtdb-export.json'), JSON.stringify({ clubs: { koc: { SECRETMARK: 1 }, triace: { x: 1 } }, accounts: { u: 1 } }));
  execFileSync('node', ['scripts/postgres/from-exports.mjs', dir, out], { cwd: repo, stdio: 'pipe' });
  const tree = JSON.parse(fs.readFileSync(path.join(out, 'pg-multiclub.json'), 'utf8'));
  assert.ok(!JSON.stringify(tree).includes('SECRETMARK'));
  assert.ok(tree.pprcClubs.ladder.seasons.y2026, 'the Ladder 2026 season is there');
  assert.deepEqual(Object.keys(tree.clubs), ['triace']);
  const rows = transform(tree), db = new PGlite(); await loadAll(db, { rows });
  assert.ok(rows.seasons.some(s => s.id === 'ladder-y2026'));
  assert.ok(rows.matches.filter(m => m.season_id === 'ladder-y2026').length > 0, 'ladder matches are loaded');
  assert.deepEqual(await verify(db, rows), []);
});

test('builderInput takes KOC 3 from po-bid when it has more matches, and leaves everything else as the koc2 export', async () => {
  const { builderInput } = await import('../../scripts/postgres/transform.mjs');
  const koc2 = { KOC2DB: { a: 1 }, TriAceDB: { t: 1 }, koc_s3: { matches: { m1: {} } } }, pobid = { KOC2DB: { a: 1 }, koc_s3: { matches: { m1: {}, m2: {}, m3: {} } } };
  assert.deepEqual(builderInput(koc2, pobid), { KOC2DB: { a: 1 }, TriAceDB: { t: 1 }, koc_s3: pobid.koc_s3 });   // koc2's older roots are kept
  assert.equal(builderInput(pobid, koc2), pobid);                      // the fuller one wins whichever way round
  assert.equal(builderInput(koc2, null), koc2);
});

test('build-input (used by refresh-pprc.sh) keeps the fuller KOC 3, so a refresh can never drop live KOC matches', async () => {
  const { execFileSync } = await import('node:child_process'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-build-')), repo = new URL('../../', import.meta.url).pathname, out = path.join(dir, 'in.json');
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ KOC2DB: { x: 1 }, koc_s3: { matches: { m1: {} } } }));
  fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ koc_s3: { matches: { m1: {}, m2: {}, m3: {} } } }));
  const said = execFileSync('node', ['scripts/postgres/build-input.mjs', path.join(dir, 'a.json'), path.join(dir, 'b.json'), out], { cwd: repo }).toString();
  assert.match(said, /koc2-20fb8 has 1, po-bid has 3; using 3/);
  const input = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(Object.keys(input.koc_s3.matches), ['m1', 'm2', 'm3']); assert.deepEqual(input.KOC2DB, { x: 1 });
  assert.match(fs.readFileSync(new URL('../../refresh-pprc.sh', import.meta.url), 'utf8'), /build-input\.mjs "\$EXPORT" "\$POBID"/);
});
