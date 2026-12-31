import express from 'express';
import path from 'node:path';
import { postgres } from './database.js';
import { createApi } from './api.js';
const port = Number(process.env.PORT || 3000);
const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:' + port).origin;
const store = postgres(process.env.DATABASE_URL);
await store.transaction(async (db) => {
  const { rows } = await db.query("select key from app_state where key in ('traice2_0','traice2_0/ladder','koc','triace2026')");
  if (rows.length !== 4) throw new Error('Run npm run db:setup before starting the club API.');
});
const app = express();
app.disable('x-powered-by');
app.use(createApi(store, { origin }));
app.use('/assets', express.static('dist/assets', { immutable: true, maxAge: '1y' }));
app.use(express.static('dist', { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.get('/{*path}', (req, res) => res.sendFile(path.resolve('dist/index.html')));
const server = app.listen(port, () => console.log('Serving ' + origin));
for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => server.close(() => store.close()));
