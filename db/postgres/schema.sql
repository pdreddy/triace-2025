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

-- Supabase serves the public schema through a REST API that anyone with the (public) anon key can call. Row-level security with no
-- policies means the API sees nothing; this migration, and any server-side code using the database password, are not affected.
do $$ declare t record; begin
  for t in select schemaname, tablename from pg_tables where schemaname in ('public', 'raw') loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
  end loop;
end $$;
