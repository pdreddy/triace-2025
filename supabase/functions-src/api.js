// The one Supabase Edge Function ("api"): every callable of the app at POST /functions/v1/api/<name>. Built into supabase/functions/api/index.js
// by scripts/build-edge.mjs (the workspace packages are bundled in, as the build script does); not run in the sandbox.
// Settings come from the Edge Function's environment: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_DB_URL are provided
// by Supabase; CRON_SECRET (16+ characters) you set with `supabase secrets set`.
import pg from 'npm:pg@8';
import { pgStore } from '@pprc/state/mutate.js';
import { handle } from '../functions/_shared/http.js';
import { supabaseAuthenticator, withCronSecret } from '../functions/_shared/auth.js';
import { supabaseAuthAdmin } from '../functions/_shared/authAdmin.js';

const get = name => Deno.env.get(name);
const pool = new pg.Pool({ connectionString: get('SUPABASE_DB_URL'), max: 3 });
const one = async (sql, params) => (await pool.query(sql, params)).rows[0].v;
const env = {
  authAdmin: supabaseAuthAdmin({ url: get('SUPABASE_URL'), serviceKey: get('SUPABASE_SERVICE_ROLE_KEY') }),
  readPublic: path => one('select read_public($1) v', [path]),
  takeBackup: () => one('select take_backup() v'),
  readKocPrivate: path => one('select read_koc_private($1) v', [path]),
  readKoc: path => one('select read_koc($1) v', [path]),
  writeKoc: ops => one('select write_koc($1::jsonb) v', [JSON.stringify(ops)]),
  writePprc: nodes => one('select write_pprc_nodes($1::jsonb) v', [JSON.stringify(nodes)])
};
const options = { store: pgStore(pool), env, authenticate: withCronSecret(get('CRON_SECRET'), supabaseAuthenticator({ url: get('SUPABASE_URL'), anonKey: get('SUPABASE_ANON_KEY') })) };
Deno.serve(request => handle(request, options));
