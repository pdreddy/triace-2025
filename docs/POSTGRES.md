# Import an existing club

Start with an isolated PostgreSQL database. Take a database backup before refreshing existing data. Use local files only. Keep the private export directory outside the web root.

## Prepare local data

For an existing `pg-multiclub.json` with `pprcMaster`, `pprcClubs` and optionally `traice2_0`, place the file in a private import directory and skip conversion. For older console exports use the importer below. It expects `koc2-20fb8-default-rtdb-export.json` and optionally `multiclub-890ea-default-rtdb-export.json` and `po-bid-default-rtdb-export.json`. Include the multiclub export to retain tournament data. The converter rebuilds club ratings and selects the fuller KOC 3 record.

```sh
node scripts/postgres/from-exports.mjs /private/exports /private/import
node scripts/postgres/migrate.mjs /private/import --dry-run
```

Review counts and unresolved player IDs. A dry run writes only to an in-memory Postgres instance.

## Load and verify

Set the server environment as described in the README. Confirm that the database URI points to the intended target. The loader **replaces typed history tables and the source documents for each imported source**. It keeps existing application state by default. Never refresh a live database without preserving any subsequent rating edits. The optional `--replace-state` flag overwrites matching tournament and ladder documents. Use it only for a deliberate restore.

```sh
node --env-file-if-exists=.env.local scripts/postgres/migrate.mjs /private/import
npm run db:setup
npm run build
npm start
```

The schema upgrades the source table from the previous trial in place. Existing KOC matches are available as archived results. Private legacy KOC accounts and live auction settings are not imported into the new competition editor.

Verify public standings and profiles against the export, test registration and a captain login, and check that an unrelated account cannot read the registration. Reissue account credentials before opening writes to the club. The importer does not transfer old authentication credentials. Rehearse rollback with a database backup before switching traffic.
