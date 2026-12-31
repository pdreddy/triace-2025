// Builds a production copy into dist-pwa and serves it, for the offline test. Supabase is pointed at an
// unreachable address so the test never touches your real project or creates users in it.
import { spawnSync, spawn } from 'node:child_process';
const port = process.env.PWA_PORT || '3200';
const env = { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_ANON_KEY: 'pwa-test' };
const build = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-pwa', '--emptyOutDir'], { env, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-pwa', '--port', port, '--strictPort'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.kill(); process.exit(0); });
server.on('exit', code => process.exit(code ?? 0));
