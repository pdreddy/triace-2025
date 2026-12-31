# Supabase deployment

Use Supabase as the PostgreSQL host. Set the server-only `DATABASE_URL` to a direct or session pooler connection string and configure TLS verification. The app uses the Node API and database-backed sessions. No browser Supabase key, Edge Function, or additional identity service is required.

Follow [installation](../README.md) and [data import](POSTGRES.md). The schema restricts direct access to raw and private data. Keep the service connection secret and keep the private schema outside the Data API's exposed schemas.
