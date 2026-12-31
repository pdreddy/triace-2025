import { postgres, initialize } from './database.js';
import { setAccount, id } from './auth.js';
import { validateAdminUsername } from './admins.js';

const store = postgres(process.env.DATABASE_URL);
try {
  await store.transaction(async (db) => {
    await initialize(db);
    if ((await db.query("select 1 from club_private.accounts where role='admin' limit 1")).rows.length) return;
    const name = validateAdminUsername(process.env.TRAICE_ADMIN_USERNAME);
    const password = process.env.TRAICE_ADMIN_PASSWORD;
    if (!password || password.length < 12)
      throw new Error('Set a TRAICE_ADMIN_PASSWORD of at least 12 characters for initial setup.');
    await setAccount(db, 'admin_' + id(), 'admin', name, password);
  });
  console.log('PostgreSQL schema ready.');
} finally {
  await store.close();
}
