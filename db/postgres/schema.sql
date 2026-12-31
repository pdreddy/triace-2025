-- PPRC history in Postgres (Supabase, Neon or any Postgres 15+). Season-wise: every match belongs to a season of a club,
-- every rating change belongs to a match, so any season can be replayed or read as it stood at its end.
-- Derived from the Firebase pprcMaster and pprcClubs trees; re-running the migration replaces these tables.

create schema if not exists raw;

-- Upgrade an existing import without copying or replacing its records.
do $$ begin
  if to_regclass('raw.firebase_nodes') is not null and to_regclass('raw.source_nodes') is null then
    alter table raw.firebase_nodes rename to source_nodes;
  end if;
end $$;

create table if not exists raw.source_nodes (          -- lossless copy of anything Firebase held, one row per top-level child
  source    text        not null,                        -- 'multiclub-890ea' or 'po-bid'
  path      text        not null,                        -- '/koc_s3/matches'
  value     jsonb,
  loaded_at timestamptz not null default now(),
  primary key (source, path)
);

create table if not exists clubs (
  id   text primary key,                                 -- 'koc', 'triace', 'ladder'
  name text not null
);

create table if not exists seasons (
  id      text primary key,                              -- 'koc-s3', 'ladder-y2026'
  club_id text not null references clubs(id),
  code    text not null,                                 -- 's3', 'y2026'
  label   text not null,                                 -- 'Season 3'
  year    int,
  unique (club_id, code)
);

create table if not exists players (
  id             text primary key,                       -- 'p_uday_p'
  name           text not null,
  name_key       text,
  seed_source    text,
  clubs          text[] not null default '{}',
  singles        numeric, doubles numeric, overall numeric,   -- current PPRC rating
  singles_courts int, doubles_courts int,                -- rated courts; more than 5 makes the rating verified
  wins           int, losses int,
  last_played    timestamptz,
  seed_singles   numeric, seed_doubles numeric,          -- starting point (UTR or default)
  utr_singles    numeric, utr_doubles numeric
);

create table if not exists teams (
  id           text primary key,                         -- 'koc-s3:team1'
  season_id    text not null references seasons(id),
  team_key     text not null,
  name         text not null,
  abbreviation text,
  grp          text,
  captain_id   text
);
create table if not exists team_members (
  team_id   text not null references teams(id) on delete cascade,
  player_id text not null,
  primary key (team_id, player_id)
);

create table if not exists matches (
  id            text primary key,
  season_id     text not null references seasons(id),
  stage         text,
  home_name     text, away_name text,
  home_team_key text, away_team_key text,
  played_at     timestamptz,
  source        jsonb,
  raw           jsonb not null                           -- the match exactly as Firebase stored it
);
create index if not exists matches_season on matches(season_id, played_at);

create table if not exists match_courts (
  match_id   text not null references matches(id) on delete cascade,
  idx        int  not null,
  label      text, type text,                            -- 'singles' | 'doubles'
  home_games int, away_games int,
  score      text, winner text,                          -- 'home' | 'away'
  primary key (match_id, idx)
);
create table if not exists court_players (
  match_id  text not null,
  court_idx int  not null,
  side      text not null,                               -- 'home' | 'away'
  player_id text not null,                               -- not a foreign key: unresolved ids are reported, not fatal
  primary key (match_id, court_idx, side, player_id),
  foreign key (match_id, court_idx) references match_courts(match_id, idx) on delete cascade
);
create index if not exists court_players_player on court_players(player_id);

create table if not exists rating_changes (              -- one row per player per court: the rating after it
  player_id    text not null,
  entry_key    text not null,
  season_id    text references seasons(id),
  match_id     text,
  court_label  text,
  court_type   text,                                     -- 'singles' | 'doubles': which rating `rating_after` is
  won          boolean,
  played_on    date,
  rating_after numeric, change numeric, overall_after numeric,
  score        text, games text,
  detail       jsonb not null,
  primary key (player_id, entry_key)
);
create index if not exists rating_changes_season on rating_changes(season_id, player_id, played_on);

create table if not exists player_season_stats (
  player_id text not null,
  season_id text not null references seasons(id),
  courts int, wins int, losses int,
  primary key (player_id, season_id)
);

create table if not exists rating_algorithm (
  id         int primary key default 1 check (id = 1),
  version    int,
  params     jsonb not null,
  built_from text[] not null default '{}'
);

-- Each player's singles and doubles rating when each season ended (the last rating change of that type inside it).
create or replace view season_end_ratings with (security_invoker = true) as
select distinct on (player_id, season_id, court_type)
       player_id, season_id, court_type, played_on as as_of, rating_after, overall_after
from rating_changes
where season_id is not null and court_type is not null
order by player_id, season_id, court_type, played_on desc, entry_key desc;

-- Live app state: each tree the Cloud Functions mutate in one transaction is one JSON document ('traice2_0' and 'traice2_0/ladder').
-- get_state / put_state are the only way in (service role: the Edge Functions); put_state is a compare-and-swap on `revision`.
create table if not exists app_state (
  key        text primary key,
  state      jsonb  not null default '{}',
  revision   bigint not null default 0,
  updated_at timestamptz not null default now()
);

create or replace function get_state(p_key text) returns table (state jsonb, revision bigint)
language sql stable security definer set search_path = public as $$ select a.state, a.revision from app_state a where a.key = p_key $$;

-- Returns the new revision, or null when the document is no longer at p_expected (somebody else saved first). Revision 0 means "does not exist yet".
create or replace function put_state(p_key text, p_expected bigint, p_state jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare r bigint;
begin
  if p_expected = 0 then
    insert into app_state(key, state, revision) values (p_key, p_state, 1) on conflict (key) do nothing returning revision into r;
  else
    update app_state set state = p_state, revision = revision + 1, updated_at = now() where key = p_key and revision = p_expected returning revision into r;
  end if;
  return r;
end $$;

-- What a visitor may read without signing in: an allowlist taken from database.rules.json, so a node added later stays private until listed here.
create table if not exists state_public_fields (key text not null, field text not null, primary key (key, field));
insert into state_public_fields (key, field)
select k, f from (values
  ('traice2_0', 'settings'), ('traice2_0', 'tierConfig'), ('traice2_0', 'configRevision'), ('traice2_0', 'tiers'), ('traice2_0', 'fixtures'),
  ('traice2_0', 'leagueRules'), ('traice2_0', 'season'), ('traice2_0', 'seasons'), ('traice2_0', 'schedules'), ('traice2_0', 'earlyBird'),
  ('traice2_0', 'calendar'), ('traice2_0', 'partnerPosts'), ('traice2_0', 'season1'),
  ('traice2_0/ladder', 'index'), ('traice2_0/ladder', 'public')
) as v(k, f) on conflict do nothing;

create or replace function public_state(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(e.key, e.value) filter (where f.field is not null), '{}'::jsonb)
  from app_state a cross join lateral jsonb_each(a.state) e
  left join state_public_fields f on f.key = a.key and f.field = e.key
  where a.key = p_key
$$;

-- The shared PPRC player data (pprcMaster, pprcClubs) is public in Firebase. read_public('pprcMaster/players/p_uday_p') returns the node in
-- exactly the shape Firebase's REST interface does, so the screens read it unchanged. Only those two roots can be asked for.
create or replace function read_public(p_path text) returns jsonb
language plpgsql stable security definer set search_path = public, raw as $$
declare parts text[] := string_to_array(trim(both '/' from p_path), '/'); v jsonb;
begin
  if coalesce(parts[1], '') not in ('pprcMaster', 'pprcClubs') or exists (select 1 from unnest(parts) x where x = '' or x in ('__proto__')) then
    raise exception 'not a public path: %', p_path using errcode = '42501';
  end if;
  if array_length(parts, 1) = 1 then
    select jsonb_object_agg(substr(path, length(parts[1]) + 3), value) into v from raw.source_nodes where source = 'multiclub-890ea' and starts_with(path, '/' || parts[1] || '/');
    return v;
  end if;
  select value into v from raw.source_nodes where source = 'multiclub-890ea' and path = '/' || parts[1] || '/' || parts[2];
  if array_length(parts, 1) > 2 then v := v #> parts[3:]; end if;
  return v;
end $$;

-- Backups: a snapshot of every live document. take_backup() is called by the backupNow function and every 6 hours by the database scheduler
-- (docs/SUPABASE_APP.md); the newest 80 are kept. Replaces the Cloud Storage copies the Firebase version made.
create table if not exists app_state_backups (id bigserial primary key, taken_at timestamptz not null default now(), documents jsonb not null);
create or replace function take_backup() returns jsonb language plpgsql security definer set search_path = public as $$
declare docs jsonb; at timestamptz := now(); teams int;
begin
  select coalesce(jsonb_object_agg(key, jsonb_build_object('revision', revision, 'state', state)), '{}'::jsonb) into docs from app_state;
  if docs = '{}'::jsonb then raise exception 'There is nothing to back up yet.' using errcode = 'P0001'; end if;
  insert into app_state_backups (taken_at, documents) values (at, docs);
  delete from app_state_backups where id not in (select id from app_state_backups order by id desc limit 80);
  select count(*) into teams from jsonb_object_keys(coalesce(docs #> '{traice2_0,state,registrations}', '{}'::jsonb));
  return jsonb_build_object('takenAt', at, 'documents', (select count(*) from jsonb_object_keys(docs)), 'teams', teams);
end $$;
revoke all on function take_backup() from public;


-- Writes whole pprcMaster nodes (players, nameIndex, utrHistory, ratings, ...) after an admin's UTR upload. Service role only; the app's
-- reads (read_public) see the change at once. The typed tables above are not touched: re-running the migration rebuilds them from these nodes.
create or replace function write_pprc_nodes(p_nodes jsonb) returns int
language plpgsql security definer set search_path = public, raw as $$
declare k text; n int := 0;
begin
  for k in select jsonb_object_keys(p_nodes) loop
    if k !~ '^[A-Za-z0-9_]+$' then raise exception 'bad node name: %', k; end if;
    insert into raw.source_nodes (source, path, value) values ('multiclub-890ea', '/pprcMaster/' || k, p_nodes -> k)
      on conflict (source, path) do update set value = excluded.value, loaded_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;


-- One consistent snapshot of the four public nodes used by a player profile.
-- Treat the id as a JSON key so it can never select a different path.
create or replace function public.player_profile(p_id text) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'info', public.read_public('pprcMaster/players') -> p_id,
    'rating', public.read_public('pprcMaster/ratings') -> p_id,
    'recent', public.read_public('pprcMaster/recent') -> p_id,
    'years', public.read_public('pprcMaster/historyYears') -> p_id
  )
$$;
revoke all on function public.player_profile(text) from public;

-- The functions are for the service role (Edge Functions) and, for public_state, for visitors. Roles exist on Supabase; skipped elsewhere.
revoke all on function get_state(text), put_state(text, bigint, jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function get_state(text), put_state(text, bigint, jsonb), public_state(text), player_profile(text) to service_role; end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then grant execute on function public_state(text), read_public(text), player_profile(text) to anon, authenticated; end if;
end $$;

-- Supabase serves the public schema through a REST API that anyone with the (public) anon key can call. Row-level security with no
-- policies means the API sees nothing; this migration, and any server-side code using the database password, are not affected.
do $$ declare t record; begin
  for t in select schemaname, tablename from pg_tables where
    (schemaname = 'public' and tablename in ('clubs','seasons','players','teams','team_members','matches',
      'match_courts','court_players','rating_changes','player_season_stats','rating_algorithm','app_state','state_public_fields','app_state_backups'))
    or (schemaname = 'raw' and tablename = 'source_nodes') loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
  end loop;
end $$;

-- Server-only authentication and operations. No API grants on this schema.
create schema if not exists club_private;
revoke all on schema club_private from public;
create table if not exists club_private.accounts (
  uid text primary key,
  role text not null check (role in ('admin','player','captain')),
  username text not null,
  salt text not null,
  password_hash text not null,
  unique (role,username)
);
create table if not exists club_private.sessions (
  digest text primary key,
  uid text not null,
  expires timestamptz not null default now() + interval '8 hours'
);
create index if not exists sessions_uid on club_private.sessions(uid);
create table if not exists club_private.attempts (
  bucket text primary key,
  attempts int not null,
  expires timestamptz not null
);
create table if not exists club_private.backups (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  documents jsonb not null
);

-- Supabase projects may grant function execution to API roles by default.
do $$ declare api_role text; begin
  foreach api_role in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on function get_state(text), put_state(text, bigint, jsonb) from %I', api_role);
      execute format('revoke all on schema club_private from %I', api_role);
      execute format('revoke all on all tables in schema club_private from %I', api_role);
    end if;
  end loop;
end $$;

-- TriAce team access codes are independently revocable. Only their digests
-- and the digests of expiring session tokens are stored.
create table if not exists club_private.season_codes (
  role text primary key, digest text unique not null
);
create table if not exists club_private.season_sessions (
  digest text primary key, role text not null references club_private.season_codes(role) on delete cascade,
  expires timestamptz not null default now() + interval '12 hours'
);

revoke all on all tables in schema club_private from public;
do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname=r) then
      execute format('revoke all on all tables in schema club_private from %I',r);
    end if;
  end loop;
end $$;

revoke all on function write_pprc_nodes(jsonb), take_backup() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function write_pprc_nodes(jsonb), take_backup() to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function write_pprc_nodes(jsonb), take_backup() from anon, authenticated;
  end if;
end $$;

-- An organizer explicitly links an account to a shared player profile and,
-- when applicable, authorizes it to act for one TRIACE team.
create table if not exists club_private.player_links (
  uid text primary key references club_private.accounts(uid) on delete cascade,
  player_id text not null unique,
  triace_team text,
  updated_at timestamptz not null default now()
);
revoke all on club_private.player_links from public;
do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname=r) then
      execute format('revoke all on club_private.player_links from %I',r);
    end if;
  end loop;
end $$;
