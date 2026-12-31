// Load the exported Firebase files into Postgres.
//   node scripts/postgres/migrate.mjs <dir> --database-url <postgres url>    replace the tables in that database
//   node scripts/postgres/migrate.mjs <dir> --dry-run                         the same into a throw-away in-memory Postgres: nothing is written anywhere
// <dir> holds pg-multiclub.json and, if you exported them, pg-pobid.json and pg-koc2.json (kept as raw JSON).
import fs from 'node:fs';
import path from 'node:path';
import { transform, rawNodes } from './transform.mjs';
import { loadAll, verify } from './load.mjs';

const args = process.argv.slice(2), flag = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const dir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--database-url') || '.local-migration';
const dry = args.includes('--dry-run'), url = flag('--database-url') || process.env.DATABASE_URL;
if (!dry && !url) { console.error('Give --database-url <postgres url> (or set DATABASE_URL), or use --dry-run.'); process.exit(2); }

const read = f => (fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) : null);
const multiclub = read('pg-multiclub.json'), others = [['po-bid', read('pg-pobid.json')], ['koc2-20fb8', read('pg-koc2.json')]].filter(([, tree]) => tree);
if (!multiclub) { console.error(`No pg-multiclub.json in ${dir}. Run: node scripts/postgres/export.mjs multiclub ${dir}`); process.exit(2); }

const rows = transform(multiclub);
const raw = [...rawNodes('multiclub-890ea', multiclub), ...others.flatMap(([source, tree]) => rawNodes(source, tree))];

let client, close = async () => {};
if (dry) { const { PGlite } = await import('@electric-sql/pglite'); client = new PGlite(); }
else { const pg = (await import('pg')).default; client = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } }); await client.connect(); close = () => client.end(); }
try {
  await loadAll(client, { rows, raw });
  const problems = await verify(client, rows);
  const { rows: bySeason } = await client.query(`select s.club_id, s.code, s.label, count(m.id)::int matches from seasons s left join matches m on m.season_id = s.id group by 1, 2, 3 order by 1, 2`);
  console.log(`${dry ? 'Dry run (in-memory Postgres)' : 'Loaded into Postgres'}:`);
  for (const t of ['clubs', 'seasons', 'players', 'teams', 'matches', 'match_courts', 'court_players', 'rating_changes', 'player_season_stats']) console.log(`  ${t.padEnd(20)} ${rows[t].length}`);
  console.log(`  raw nodes            ${raw.length}  from ${['multiclub-890ea', ...others.map(([source]) => source)].join(', ')}`);
  console.log('Seasons:'); for (const s of bySeason) console.log(`  ${s.club_id}-${s.code}  ${s.label}: ${s.matches} matches`);
  if (problems.length) { console.log('\nCheck these:'); problems.forEach(p => console.log('  - ' + p)); }
  if (problems.some(p => !p.startsWith('warning:'))) process.exitCode = 1; else console.log('\nAll counts match.');
} finally { await close(); }
