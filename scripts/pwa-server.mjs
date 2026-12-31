// Serve an isolated production build for the offline test.
import { spawnSync, spawn } from 'node:child_process';
const port = process.env.PWA_PORT || '3200';
const env = process.env;
const build = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-pwa', '--emptyOutDir'], { env, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
const server = spawn('npx', ['vite', 'preview', '--outDir', 'dist-pwa', '--port', port, '--strictPort'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.kill(); process.exit(0); });
server.on('exit', code => process.exit(code ?? 0));
