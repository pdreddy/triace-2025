import { postgres, backup } from './database.js';
import { sweep } from './ladder.js';
const store = postgres(process.env.DATABASE_URL);
try {
  await store.transaction(async (db) => {
    await db.query('delete from club_private.sessions where expires<=now()');
    await db.query('delete from club_private.season_sessions where expires<=now()');
    await db.query('delete from club_private.attempts where expires<=now()');
    await sweep(db);
    if (process.argv.includes('--backup')) await backup(db);
  });
} finally {
  await store.close();
}
