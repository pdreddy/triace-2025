# Run Traice in IntelliJ IDEA

1. Install Node.js **24 LTS** (24.12 or newer) and restart IntelliJ if necessary.
2. Extract this project and choose **File → Open** in IntelliJ. Select the folder containing `package.json`. Open the Terminal tab in that folder.
3. Verify `node --version` and `npm --version`. In Settings → Languages & Frameworks → Node.js (or JavaScript Runtime), select your Node interpreter if your IntelliJ edition provides JavaScript support. The Terminal method also works without IDE JavaScript support. This is an npm app, not a Java/Maven project.
4. Run:

   ```sh
   npm run setup
   ```

5. In the project tree, copy `.env.demo.example` to **`.env.demo.local`**. Keep the file at the project root. Set `TRAICE_ADMIN_PASSWORD` to a local test password with at least eight characters. Quote values containing `#`. Do not use the `VITE_` prefix for passwords. Username defaults to `reddi2026`.
6. Start the local demo:

   ```sh
   npm run demo
   ```

7. Open the address printed in the Terminal (port 3000). Register a three-player team, check the public Tier list, then choose Admin and sign in using `reddi2026` and the local password you set.

The demo persists test data in `.local-demo/state.json`. It never connects to a real database. Stop with Ctrl+C. The login and database files are intentionally excluded from the downloadable archive; you create your own local credentials. Do not delete the `functions/` folder: it contains validation code shared by the app and server.

## Optional IntelliJ Run configuration

Choose Run → Edit Configurations → + → npm (if supported). Select the root `package.json`, command `run`, script `demo`, and your Node interpreter. Alternatively, run `npm run demo` in the Terminal.

## Tests

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser tests start a separate isolated demo on port 3100. Keep that port free. They supply their own test-only admin password; they do not read your registrations or connect to a real database.

## Supabase

See README.md ("Running on Supabase") and docs/SUPABASE_APP.md for the project setup, the first administrator, environment variables and deployment. Nothing in the local demo or the browser tests needs a Supabase account.
