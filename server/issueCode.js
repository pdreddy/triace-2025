import { postgres } from './database.js';
import { issueCode, roles } from './triace.js';
const role = process.argv[2]?.toUpperCase();
if (!roles.includes(role)) throw Error('Choose a role from ' + roles.join(', '));
const store = postgres(process.env.DATABASE_URL);
try {
  const code = await store.transaction(db => issueCode(db, role));
  console.log('New TriAce password for %s (shown once): %s',role,code);
} finally { await store.close(); }
