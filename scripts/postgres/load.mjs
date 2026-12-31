// Rows (from transform.mjs) and raw Firebase nodes -> Postgres. `client` is anything with query(sql, params): pg's Client or PGlite.
import fs from 'node:fs';

const TYPED = ['clubs', 'seasons', 'players', 'teams', 'team_members', 'matches', 'match_courts', 'court_players', 'rating_changes', 'player_season_stats', 'rating_algorithm'];
export const schemaSql = () => fs.readFileSync(new URL('../../db/postgres/schema.sql', import.meta.url), 'utf8');

// Statements without parameters may hold several commands (the schema): PGlite runs those with exec(), pg's query() already does.
const exec = (client, sql) => (client.exec ? client.exec(sql) : client.query(sql));

// One statement per table: the rows travel as a single JSON parameter and Postgres expands them with the table's own columns.
const insertRows = (client, table, rows, schema = '') => rows.length ? client.query(`insert into ${schema}${table} select * from jsonb_populate_recordset(null::${schema}${table}, $1::jsonb)`, [JSON.stringify(rows)]) : null;

export async function loadAll(client, { rows, raw = [] }) {
  await exec(client, 'begin');
  try {
    await exec(client, schemaSql());
    await exec(client, `truncate ${[...TYPED].reverse().join(', ')} cascade`);          // the typed tables are derived: a re-run replaces them
    for (const table of TYPED) await insertRows(client, table, rows[table] || []);
    for (const source of new Set(raw.map(r => r.source))) await client.query('delete from raw.firebase_nodes where source = $1', [source]);
    await insertRows(client, 'firebase_nodes', raw.map(r => ({ ...r, loaded_at: new Date().toISOString() })), 'raw.');
    await exec(client, 'commit');
  } catch (e) { await exec(client, 'rollback'); throw e; }
}

// Row counts must match what was loaded (an error); ids the data refers to should exist (a warning: the data itself may be stale).
export async function verify(client, rows) {
  const problems = [];
  for (const table of TYPED) {
    const { rows: [{ n }] } = await client.query(`select count(*)::int n from ${table}`);
    if (n !== (rows[table] || []).length) problems.push(`${table}: database has ${n}, expected ${(rows[table] || []).length}`);
  }
  const orphans = await client.query('select distinct player_id from court_players where player_id not in (select id from players) order by 1');
  if (orphans.rows.length) problems.push(`warning: ${orphans.rows.length} player ids on courts are not in players (${orphans.rows.map(r => r.player_id).join(', ')})`);
  return problems;
}
