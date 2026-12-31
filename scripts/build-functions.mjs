// Bundles the Cloud Functions with the workspace packages they use (packages/*) into functions/dist/index.js.
// Firebase uploads only the functions/ folder, so code that lives in packages/ has to be inside the bundle.
// firebase-admin and firebase-functions stay external: Firebase installs them from functions/package.json.
// Run by `firebase deploy` (firebase.json predeploy), by `npm run emulators` / `npm run test:rules`, and by ship.sh.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

export async function buildFunctions({ outfile = fileURLToPath(new URL('functions/dist/index.js', root)), metafile = false } = {}) {
  return build({
    entryPoints: [fileURLToPath(new URL('functions/index.js', root))],
    outfile, bundle: true, platform: 'node', format: 'esm', target: 'node22', metafile, logLevel: 'warning',
    external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*']
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildFunctions();
  console.log('Built functions/dist/index.js');
}
