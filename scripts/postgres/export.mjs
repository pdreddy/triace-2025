// Dump Firebase to JSON files for the Postgres migration. Read-only.
//   node scripts/postgres/export.mjs multiclub <outDir>   multiclub-890ea: pprcMaster + pprcClubs (public paths, no key). With GOOGLE_APPLICATION_CREDENTIALS
//                                                         for that project it also takes every other root (live TRIACE and ladder data) as raw JSON.
//   node scripts/postgres/export.mjs pobid <outDir>       KOC's po-bid database (needs its key)
//   node scripts/postgres/export.mjs koc2 <outDir>        the old KOC 2 database koc2-20fb8 (needs its key)
// Never reads clubs/koc (live KOC data in the shared project): that one child is skipped, every other child of clubs is read.
import fs from 'node:fs';
import path from 'node:path';

const PROJECTS = { multiclub: { id: 'multiclub-890ea', file: 'pg-multiclub.json' }, pobid: { id: 'po-bid', file: 'pg-pobid.json' }, koc2: { id: 'koc2-20fb8', file: 'pg-koc2.json' } };
const [, , which, outDir = '.local-migration'] = process.argv, project = PROJECTS[which];
if (!project) { console.error('usage: export.mjs <multiclub|pobid|koc2> [outDir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const base = `https://${project.id}-default-rtdb.firebaseio.com`;
const forbidden = p => /^\/?clubs\/koc(\/|$)/.test(p);

let token = '';
async function get(p, query = '') {
  if (forbidden(p)) throw new Error(`refusing to read ${p}: live KOC data`);
  const sep = query ? '&' : '', auth = token ? `${sep}access_token=${token}` : '';
  const res = await fetch(`${base}/${p}.json?${query}${auth}`);
  if (!res.ok) throw new Error(`${p || '/'}: HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
  return res.json();
}

const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (keyFile) {
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  if (key.project_id !== project.id) { console.error(`That key is for project "${key.project_id}", but this export is for ${project.id}.`); process.exit(2); }
  const { cert, initializeApp } = await import('firebase-admin/app');
  token = (await initializeApp({ credential: cert(key) }).options.credential.getAccessToken()).access_token;
} else if (which !== 'multiclub') { console.error(`Set GOOGLE_APPLICATION_CREDENTIALS to the ${project.id} service-account key file (it stays on your computer).`); process.exit(2); }

const tree = {};
const roots = token ? Object.keys(await get('', 'shallow=true')) : ['pprcMaster', 'pprcClubs'];
for (const root of roots) {
  if (root === 'clubs') {                                              // everything under clubs except koc
    tree.clubs = {};
    for (const club of Object.keys(await get('clubs', 'shallow=true'))) if (!forbidden(`clubs/${club}`)) tree.clubs[club] = await get(`clubs/${club}`);
    console.log(`clubs: ${Object.keys(tree.clubs).join(', ')} (koc skipped)`);
  } else tree[root] = await get(root);
  if (root !== 'clubs') console.log(`${root}: ${tree[root] && typeof tree[root] === 'object' ? Object.keys(tree[root]).length + ' keys' : 'value'}`);
}
fs.writeFileSync(path.join(outDir, project.file), JSON.stringify(tree));
console.log(`Saved ${project.file} to ${outDir}`);
