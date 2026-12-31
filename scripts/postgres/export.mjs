// Dump Firebase to JSON files for the Postgres migration. Read-only.
//   node scripts/postgres/export.mjs multiclub <outDir>   pprcMaster + pprcClubs of multiclub-890ea (public paths, no key needed)
//   node scripts/postgres/export.mjs pobid <outDir>       everything in KOC's po-bid database (needs GOOGLE_APPLICATION_CREDENTIALS)
// Never reads clubs/koc: the multiclub export names its two paths, and any path starting with clubs is refused.
import fs from 'node:fs';
import path from 'node:path';

const URLS = { multiclub: 'https://multiclub-890ea-default-rtdb.firebaseio.com', pobid: 'https://po-bid-default-rtdb.firebaseio.com' };
const [, , which, outDir = '.local-migration'] = process.argv;
if (!URLS[which]) { console.error('usage: export.mjs <multiclub|pobid> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const guard = p => { if (/^\/?clubs(\/|$)/.test(p)) throw new Error(`refusing to read ${p}: live KOC data`); return p; };

async function get(base, p, token) {
  const res = await fetch(`${base}/${guard(p)}.json${token ? `?access_token=${token}` : ''}`);
  if (!res.ok) throw new Error(`${p}: HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
  return res.json();
}

if (which === 'multiclub') {
  const tree = {};
  for (const root of ['pprcMaster', 'pprcClubs']) { tree[root] = await get(URLS.multiclub, root); console.log(`${root}: ${Object.keys(tree[root] || {}).length} keys`); }
  fs.writeFileSync(path.join(outDir, 'pg-multiclub.json'), JSON.stringify(tree));
} else {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the po-bid service-account key file (it stays on your computer).'); process.exit(2); }
  const { cert, initializeApp } = await import('firebase-admin/app');
  const key = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  if (key.project_id !== 'po-bid') { console.error(`That key is for project "${key.project_id}", not po-bid.`); process.exit(2); }
  const { access_token: token } = await initializeApp({ credential: cert(key) }).options.credential.getAccessToken();
  const shallow = await (await fetch(`${URLS.pobid}/.json?shallow=true&access_token=${token}`)).json();
  if (shallow.error) throw new Error(`po-bid: ${shallow.error}`);
  const tree = {};
  for (const root of Object.keys(shallow)) { tree[root] = await get(URLS.pobid, root, token); console.log(`${root}: ${tree[root] && typeof tree[root] === 'object' ? Object.keys(tree[root]).length : 1} keys`); }
  fs.writeFileSync(path.join(outDir, 'pg-pobid.json'), JSON.stringify(tree));
}
console.log(`Saved to ${outDir}`);
