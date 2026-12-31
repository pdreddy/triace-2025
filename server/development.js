import { issueCode, roles } from './triace.js';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { createApi } from './api.js';
import { setAccount } from './auth.js';
import { postgres, initialize, document, save } from './database.js';
import { writeNodes } from './ratings.js';

export async function localDatabase(env = {}) {
  const store = new PGlite();
  const password = env.TRAICE_ADMIN_PASSWORD || randomBytes(18).toString('base64url');
  if (!env.TRAICE_ADMIN_PASSWORD) console.log('Local demo password for this run:', password);
  await store.transaction(async (db) => {
    await initialize(db);
    for (const role of roles) await issueCode(db,role,role==='ADMIN'?'ADMIN#2026':role+'#');
    await setAccount(db, 'demo-admin', 'admin', env.TRAICE_ADMIN_USERNAME || 'reddi2026', password);
    if (env.TRAICE_DEMO_PROFILE === 'group-a') {
      const { groupAPractice, GROUP_A_PASSWORD } = await import('../scripts/group-a-practice.mjs');
      const practice = groupAPractice();
      const state = await document(db, 'traice2_0');
      await save(db, 'traice2_0', { ...state, groupAPractice: practice.practice });
      await save(db, 'traice2_0/ladder', practice.ladder);
      await writeNodes(db, 'pprcMaster', practice.pprc.pprcMaster);
      for (const account of practice.accounts)
        await setAccount(db, account.uid, 'player', account.username, GROUP_A_PASSWORD);
    }
  });
  return store;
}

export function developmentApi(env, demo) {
  return {
    name: 'club-postgres',
    async configureServer(server) {
      const store = demo ? await localDatabase(env) : postgres(env.DATABASE_URL);
      server.middlewares.use(createApi(store, { demo, origin: demo ? undefined : env.APP_ORIGIN }));
      server.httpServer?.once('close', () => store.close());
    },
  };
}
