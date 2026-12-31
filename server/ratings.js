import { applyUtrUpdates, validateUtrUpdates } from '@pprc/core/pprcSync.js';
import { fail } from './auth.js';

export async function readPublic(db, path) {
  if (!/^(pprcMaster|pprcClubs)(\/[a-zA-Z0-9_.-]+)*$/.test(path)) fail(403, 'Unknown public data.');
  return (await db.query('select read_public($1) as data', [path])).rows[0].data;
}

export async function writeNodes(db, root, nodes) {
  for (const [name, value] of Object.entries(nodes)) {
    await db.query(
      `insert into raw.source_nodes(source,path,value) values ('multiclub-890ea',$1,$2)
      on conflict(source,path) do update set value=excluded.value,loaded_at=now()`,
      ['/' + root + '/' + name, JSON.stringify(value)],
    );
  }
}

export async function syncRatings(db, payload) {
  await db.query(
    "select path from raw.source_nodes where source='multiclub-890ea' and path='/pprcMaster/players' for update",
  );
  const master = await readPublic(db, 'pprcMaster');
  if (!master?.players) fail(400, 'Import the club player list first.');
  let result;
  const clubs = await readPublic(db, 'pprcClubs');
  try {
    result = applyUtrUpdates({ pprcMaster: master, clubs: clubs || {} }, validateUtrUpdates(payload.updates));
  } catch (error) {
    fail(400, error.message);
  }
  const history = master.utrHistory || {};
  for (const [key, changes] of Object.entries(result.utrHistory)) history[key] = { ...history[key], ...changes };
  await writeNodes(db, 'pprcMaster', {
    players: { ...master.players, ...result.changedPlayers },
    nameIndex: { ...master.nameIndex, ...result.newIndex },
    utrHistory: history,
    ...result.derived,
  });
  return result.summary;
}

export async function kocResults(db) {
  const { rows } = await db.query(`select s.id, s.label, m.id as match_id, m.home_name, m.away_name,
    m.stage, m.played_at, count(*) filter(where c.winner='home')::int as home,
    count(*) filter(where c.winner='away')::int as away
    from seasons s left join matches m on m.season_id=s.id
    left join match_courts c on c.match_id=m.id
    where s.club_id='koc' group by s.id, m.id order by s.year desc, s.id desc, m.played_at desc, m.id`);
  return rows;
}
