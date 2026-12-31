-- PPRC history in Postgres (Supabase, Neon or any Postgres 15+). Season-wise: every match belongs to a season of a club,
-- every rating change belongs to a match, so any season can be replayed or read as it stood at its end.
-- Derived from the Firebase pprcMaster and pprcClubs trees; re-running the migration replaces these tables.

create schema if not exists raw;

create table if not exists raw.firebase_nodes (          -- lossless copy of anything Firebase held, one row per top-level child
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
    select jsonb_object_agg(substr(path, length(parts[1]) + 3), value) into v from raw.firebase_nodes where source = 'multiclub-890ea' and starts_with(path, '/' || parts[1] || '/');
    return v;
  end if;
  select value into v from raw.firebase_nodes where source = 'multiclub-890ea' and path = '/' || parts[1] || '/' || parts[2];
  if array_length(parts, 1) > 2 then v := v #> parts[3:]; end if;
  return v;
end $$;

-- KOC's season data (koc_s3, the older KOC2DB seasons) copied from Firebase, read the way Firebase's rules allowed: any signed-in
-- visitor (a visitor's anonymous sign-in counts), nobody else. Accounts, wallets and predictions are NOT readable here. The newest copy
-- of a path wins: po-bid (KOC 3) before koc2-20fb8 (KOC 2).
create or replace function read_koc(p_path text) returns jsonb
language plpgsql stable security definer set search_path = public, raw as $$
declare parts text[] := string_to_array(trim(both '/' from p_path), '/'); v jsonb;
begin
  if coalesce(parts[1], '') not in ('koc_s3', 'KOC2DB', 'KOC2DBPONEW') or exists (select 1 from unnest(parts) x where x = '' or x = '__proto__') then
    raise exception 'not a KOC path: %', p_path using errcode = '42501';
  end if;
  if array_length(parts, 1) = 1 then
    select jsonb_object_agg(substr(path, length(parts[1]) + 3), value) into v from raw.firebase_nodes
      where source = (select source from raw.firebase_nodes where starts_with(path, '/' || parts[1] || '/') and source in ('po-bid', 'koc2-20fb8') order by source = 'po-bid' desc limit 1)
        and starts_with(path, '/' || parts[1] || '/') and value is not null and jsonb_typeof(value) <> 'null';
    return v;
  end if;
  select value into v from raw.firebase_nodes where source in ('po-bid', 'koc2-20fb8') and path = '/' || parts[1] || '/' || parts[2] order by source = 'po-bid' desc limit 1;
  if array_length(parts, 1) > 2 then v := v #> parts[3:]; end if;
  return v;
end $$;

-- KOC accounts and players (masterPprcUsers, players, claims, ...): the same copy, for the service role only (the Edge Function checks the person
-- first, kocAccess.js). A node is /<root>/<id>; the source is po-bid.
create or replace function read_koc_private(p_path text) returns jsonb
language plpgsql stable security definer set search_path = public, raw as $$
declare parts text[] := string_to_array(trim(both '/' from p_path), '/'); v jsonb;
begin
  if coalesce(parts[1], '') not in ('masterPprcUsers', 'players', 'playerSearchIndex', 'playerClaims', 'claimedRosters', 'claimRequests', 'playerAliases', 'ratingsMaster', 'playerAdmin')
     or exists (select 1 from unnest(parts) x where x = '' or x = '__proto__') then
    raise exception 'not a KOC account path: %', p_path using errcode = '42501';
  end if;
  if array_length(parts, 1) = 1 then
    select jsonb_object_agg(substr(path, length(parts[1]) + 3), value) into v from raw.firebase_nodes where source = 'po-bid' and starts_with(path, '/' || parts[1] || '/') and value is not null and jsonb_typeof(value) <> 'null';
    return v;
  end if;
  select value into v from raw.firebase_nodes where source = 'po-bid' and path = '/' || parts[1] || '/' || parts[2];
  if array_length(parts, 1) > 2 then v := v #> parts[3:]; end if;
  return v;
end $$;

-- Sets a value inside a JSON document at a path, creating the objects on the way; a JSON null removes the key (as Firebase does).
create or replace function jsonb_put(base jsonb, p text[], v jsonb) returns jsonb language plpgsql immutable as $$
declare k text := p[1]; child jsonb;
begin
  if array_length(p, 1) is null then return v; end if;
  base := case when jsonb_typeof(base) = 'object' then base else '{}'::jsonb end;
  if array_length(p, 1) = 1 then
    return case when v is null or jsonb_typeof(v) = 'null' then base - k else jsonb_set(base, array[k], v, true) end;
  end if;
  child := jsonb_put(base -> k, p[2:], v);
  return case when child = '{}'::jsonb then base - k else jsonb_set(base, array[k], child, true) end;
end $$;

-- KOC writes (the current season only): [{ "path": "koc_s3/teams/t1/name", "value": "Aces" }, ...], applied together or not at all.
-- A path is the season root, the top-level child (one row each) and anything below it; a null value removes it. Service role only: the
-- Edge Function decides who may write what (supabase/functions/_shared/kocAccess.js).
create or replace function write_koc(p_ops jsonb) returns int
language plpgsql security definer set search_path = public, raw as $$
declare op jsonb; parts text[]; row_path text; cur jsonb; n int := 0;
begin
  for op in select * from jsonb_array_elements(p_ops) loop
    parts := string_to_array(trim(both '/' from op ->> 'path'), '/');
    if parts[1] not in ('koc_s3', 'masterPprcUsers', 'players', 'playerSearchIndex', 'playerClaims', 'claimedRosters', 'claimRequests', 'playerAliases', 'ratingsMaster', 'playerAdmin') or array_length(parts, 1) < 2 or exists (select 1 from unnest(parts) x where x = '' or x = '__proto__') then
      raise exception 'not a writable KOC path: %', op ->> 'path' using errcode = '42501';
    end if;
    row_path := '/' || parts[1] || '/' || parts[2];
    select value into cur from raw.firebase_nodes where source = 'po-bid' and path = row_path for update;
    if cur is null then select value into cur from raw.firebase_nodes where source = 'koc2-20fb8' and path = row_path; end if;
    cur := jsonb_put(cur, parts[3:], op -> 'value');
    insert into raw.firebase_nodes (source, path, value) values ('po-bid', row_path, cur) on conflict (source, path) do update set value = excluded.value, loaded_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- Writes whole pprcMaster nodes (players, nameIndex, utrHistory, ratings, ...) after an admin's UTR upload. Service role only; the app's
-- reads (read_public) see the change at once. The typed tables above are not touched: re-running the migration rebuilds them from these nodes.
create or replace function write_pprc_nodes(p_nodes jsonb) returns int
language plpgsql security definer set search_path = public, raw as $$
declare k text; n int := 0;
begin
  for k in select jsonb_object_keys(p_nodes) loop
    if k !~ '^[A-Za-z0-9_]+$' then raise exception 'bad node name: %', k; end if;
    insert into raw.firebase_nodes (source, path, value) values ('multiclub-890ea', '/pprcMaster/' || k, p_nodes -> k)
      on conflict (source, path) do update set value = excluded.value, loaded_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- The functions are for the service role (Edge Functions) and, for public_state, for visitors. Roles exist on Supabase; skipped elsewhere.
revoke all on function get_state(text), put_state(text, bigint, jsonb), write_pprc_nodes(jsonb), write_koc(jsonb), read_koc_private(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function get_state(text), put_state(text, bigint, jsonb), public_state(text), take_backup(), write_koc(jsonb), read_koc_private(text), write_pprc_nodes(jsonb) to service_role; end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then grant execute on function public_state(text), read_public(text) to anon, authenticated; grant execute on function read_koc(text) to authenticated; end if;
end $$;

-- Supabase serves the public schema through a REST API that anyone with the (public) anon key can call. Row-level security with no
-- policies means the API sees nothing; this migration, and any server-side code using the database password, are not affected.
do $$ declare t record; begin
  for t in select schemaname, tablename from pg_tables where schemaname in ('public', 'raw') loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
  end loop;
end $$;
