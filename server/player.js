import { postgres } from './database.js';
import { id, setAccount } from './auth.js';
import { ladderAction } from './ladder.js';

const [username, playerId] = process.argv.slice(2);
const password = process.env.PLAYER_PASSWORD;
if (!/^[a-z][a-z0-9._-]{2,30}$/.test(username || '') || !playerId || !password || password.length < 12)
  throw new Error('Provide username, player ID and PLAYER_PASSWORD (12+ characters).');
const store = postgres(process.env.DATABASE_URL);
try {
  await store.transaction(async (db) => {
    const uid = 'player_' + id();
    await setAccount(db, uid, 'player', username, password);
    await ladderAction(
      db,
      { action: 'link', uid, playerId, reason: 'Provisioned by server operator' },
      { admin: true, uid: 'system' },
    );
  });
  console.log('Player account linked.');
} finally {
  await store.close();
}
