// Bundles the Supabase Edge Function with the workspace packages it uses into supabase/functions/api/index.js (the folder `supabase functions deploy api` uploads).
// npm: and node: imports stay as they are: Deno resolves them itself.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export async function buildEdge({ outfile = fileURLToPath(new URL('supabase/functions/api/index.js', root)), metafile = false } = {}) {
  return build({ entryPoints: [fileURLToPath(new URL('supabase/functions-src/api.js', root))], outfile, bundle: true, platform: 'neutral', format: 'esm', target: 'es2022', mainFields: ['module', 'main'], conditions: ['import'], metafile, logLevel: 'warning', external: ['npm:*', 'node:*'] });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await buildEdge(); console.log('Built supabase/functions/api/index.js'); }
