// The phase B check: do Firebase and Supabase give the app the same data? Read-only on both.
//   node scripts/postgres/compare-reads.mjs --supabase-url https://<ref>.supabase.co --anon-key <anon key> [--players 12]
// Compares the PPRC player data (list, and a sample of full profiles) and every public tournament node. Differences are expected only where the
// data changed after the last migration (Firebase edits since then, or fixes such as the name decisions that are not yet refreshed in Firebase).
const args = process.argv.slice(2), flag = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const supabaseUrl = (flag('--supabase-url', process.env.VITE_SUPABASE_URL) || '').replace(/\/$/, ''), anonKey = flag('--anon-key', process.env.VITE_SUPABASE_ANON_KEY), sample = Number(flag('--players', 12));
if (!supabaseUrl || !anonKey) { console.error('Give --supabase-url and --anon-key (the anon key is public; never use the service-role key here).'); process.exit(2); }
const FIREBASE = { multiclub: 'https://multiclub-890ea-default-rtdb.firebaseio.com', tournament: process.env.VITE_FIREBASE_DATABASE_URL || 'https://multiclub-890ea-default-rtdb.firebaseio.com' };
const ROOT = process.env.VITE_DB_ROOT || 'traice2_0';

const canon = v => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const firebase = async (base, path) => { const r = await fetch(`${base}/${path}.json`); if (!r.ok) throw new Error(`Firebase ${path}: ${r.status}`); return r.json(); };
const rpc = async (fn, body) => { const r = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`Supabase ${fn}: ${r.status}`); return r.json(); };

const results = [];
const compare = (label, a, b) => results.push({ label, same: canon(a ?? null) === canon(b ?? null), a, b });

const list = await firebase(FIREBASE.multiclub, 'pprcMaster/playerList');
compare('pprcMaster/playerList', list, await rpc('read_public', { p_path: 'pprcMaster/playerList' }));
const ids = Object.keys(list || {}).sort().filter((_, i, all) => i % Math.max(1, Math.floor(all.length / sample)) === 0).slice(0, sample);
for (const id of ids) for (const node of ['players', 'ratings', 'recent', 'historyYears']) {
  const path = `pprcMaster/${node}/${id}`; compare(path, await firebase(FIREBASE.multiclub, path), await rpc('read_public', { p_path: path }));
}
const clubs = await firebase(FIREBASE.multiclub, 'pprcClubs?shallow=true');
for (const club of Object.keys(clubs || {})) compare(`pprcClubs/${club}/meta`, await firebase(FIREBASE.multiclub, `pprcClubs/${club}/meta`), await rpc('read_public', { p_path: `pprcClubs/${club}/meta` }));

const doc = await rpc('public_state', { p_key: ROOT });
for (const key of ['settings', 'tierConfig', 'configRevision', 'tiers', 'fixtures', 'leagueRules', 'season', 'seasons', 'schedules', 'earlyBird', 'calendar', 'partnerPosts', 'season1'])
  compare(`${ROOT}/${key}`, await firebase(FIREBASE.tournament, `${ROOT}/${key}`).catch(() => null), doc[key]);
const ladder = await rpc('public_state', { p_key: `${ROOT}/ladder` });
for (const key of ['index', 'public']) compare(`${ROOT}/ladder/${key}`, await firebase(FIREBASE.tournament, `${ROOT}/ladder/${key}`).catch(() => null), ladder[key]);

const bad = results.filter(r => !r.same);
for (const r of results) console.log(`${r.same ? 'same     ' : 'DIFFERENT'}  ${r.label}`);
console.log(`\n${results.length - bad.length} of ${results.length} the same.`);
if (bad.length) console.log('Different ones are expected only where the data changed after the last migration or was fixed here and not yet refreshed in Firebase.');
process.exitCode = bad.length ? 1 : 0;
