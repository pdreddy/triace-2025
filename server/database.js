import pg from 'pg';
import { initialState } from '@traice/core/tournament.js';
import { syncGroupRosterNames } from '@traice/core/leagueGroups.js';
import { schemaSql } from '../scripts/postgres/load.mjs';

export function postgres(url) {
  if (!url) throw new Error('Set DATABASE_URL to a PostgreSQL or Supabase connection URI.');
  const pool = new pg.Pool({ connectionString: url, max: 8, connectionTimeoutMillis: 10000 });
  return {
    close: () => pool.end(),
    async transaction(fn) {
      const db = await pool.connect();
      try {
        await db.query('begin');
        const result = await fn(db);
        await db.query('commit');
        return result;
      } catch (error) {
        await db.query('rollback');
        throw error;
      } finally {
        db.release();
      }
    },
  };
}

export async function initialize(db) {
  if (db.exec) await db.exec(schemaSql());
  else await db.query(schemaSql());
  for (const [key, state] of [
    ['traice2_0', initialState()],
    ['traice2_0/ladder', {}],
    ['triace2026', {}],
    ['koc', { version: 0, seasons: [] }],
  ]) {
    await db.query('insert into app_state(key,state,revision) values ($1,$2,1) on conflict do nothing', [
      key,
      JSON.stringify(state),
    ]);
  }
}

export async function document(db, key, lock = false) {
  const { rows } = await db.query('select state from app_state where key=$1' + (lock ? ' for update' : ''), [key]);
  if (!rows.length) throw new Error('Missing document. Run npm run db:setup.');
  return rows[0].state;
}

export async function save(db, key, state) {
  if (key === 'traice2_0') syncGroupRosterNames(state);
  await db.query('update app_state set state=$2, revision=revision+1, updated_at=now() where key=$1', [
    key,
    JSON.stringify(state),
  ]);
}

export async function backup(db) {
  const {
    rows: [row],
  } = await db.query(`insert into club_private.backups(documents)
    select jsonb_object_agg(key,state) from app_state returning id`);
  await db.query(
    'delete from club_private.backups where id in (select id from club_private.backups order by id desc offset 80)',
  );
  return { bucket: 'PostgreSQL', json: 'snapshot #' + row.id };
}
