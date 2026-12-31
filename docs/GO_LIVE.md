# Deployment checklist

- Provision a dedicated PostgreSQL database and a Node 24 server behind HTTPS.
- Import and verify a copy of the club data using [the migration guide](POSTGRES.md).
- Follow the [server setup steps](../README.md) and confirm the application origin matches the browser address.
- Test organizer, captain, player and guest access with separate browser sessions. Verify the replacement KOC feature set with organizers before moving existing KOC users.
- Configure hourly maintenance, snapshots, database backups, and a tested restore procedure.
- Freeze edits on the old system, reconcile final results and registrations, and issue new credentials before routing users to this deployment.
- Monitor the health endpoint and sign-in errors. If a rollback is needed, preserve writes made since cutover before redirecting users.
