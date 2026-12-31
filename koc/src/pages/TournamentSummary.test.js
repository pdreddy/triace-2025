import { buildFixtureRows, groupRowsByRound, buildShareText, stripEmoji } from './TournamentSummary';

const teams = {
  t1: { id: 't1', name: 'Chill Super Kings', abbreviation: 'CSK', group: 'A' },
  t2: { id: 't2', name: 'Royal Chill Badgers', abbreviation: 'RCB', group: 'A' },
  t3: { id: 't3', name: 'Mega Lions', abbreviation: 'ML', group: 'B' },
  t4: { id: 't4', name: "Karna's Crusaders", abbreviation: 'KC', group: 'B' },
  t5: { id: 't5', name: 'Court Masters', abbreviation: 'CM', group: 'A' },
  t6: { id: 't6', name: 'Rally Squad', abbreviation: 'RS', group: 'B' }
};

const schedule = {
  'A-r1-m1': { id: 'A-r1-m1', type: 'match', round: 1, date: '2026-07-19', time: '5 PM', group: 'A', team1Id: 't1', team2Id: 't2' },
  'B-r1-m1': { id: 'B-r1-m1', type: 'match', round: 1, date: '2026-07-20', time: '6 PM', group: 'B', team1Id: 't3', team2Id: 't4' },
  'A-r2-m1': { id: 'A-r2-m1', type: 'match', round: 2, date: '2026-07-26', time: '5 PM', group: 'A', team1Id: 't5', team2Id: 't1' },
  'B-r2-m1': { id: 'B-r2-m1', type: 'match', round: 2, date: '2026-07-27', time: '6 PM', group: 'B', team1Id: 't6', team2Id: 't3' },
  buffer1: { id: 'buffer1', type: 'buffer', date: '2026-08-02' }
};

const matches = [
  { id: 'm1', scheduleId: 'A-r1-m1', status: 'APPROVED', t1Id: 't1', t2Id: 't2', win: 'Chill Super Kings', g1: 18, g2: 12, s1: 3, s2: 2 },
  { id: 'm2', scheduleId: 'A-r2-m1', status: 'APPROVED', t1Id: 't5', t2Id: 't1', win: 'Court Masters', g1: 20, g2: 10, s1: 3, s2: 1 },
  { id: 'm3', scheduleId: 'B-r2-m1', status: 'APPROVED', t1Id: 't6', t2Id: 't3', win: 'Rally Squad', g1: 15, g2: 14, s1: 3, s2: 2 }
];

test('buffer weeks are excluded and completed vs pending is determined by an approved match existing for the fixture', () => {
  const rows = buildFixtureRows(schedule, matches, teams);
  expect(rows).toHaveLength(4);
  const csk = rows.find(r => r.fixture.id === 'A-r1-m1');
  const mega = rows.find(r => r.fixture.id === 'B-r1-m1');
  expect(csk.completed).toBe(true);
  expect(mega.completed).toBe(false);
});

test('groupRowsByRound (page display) splits by round+date, unlike the share text which merges by week number', () => {
  const rows = buildFixtureRows(schedule, matches, teams);
  const rounds = groupRowsByRound(rows);
  // Week 1 has two different dates (Jul 19 / Jul 20) -> two separate round entries for page display.
  expect(rounds.filter(r => r.round === 1)).toHaveLength(2);
});

test('a fully-completed week collapses to one line, with no per-match detail', () => {
  const rows = buildFixtureRows(schedule, matches, teams);
  const groupCounts = [{ group: 'A', total: 2, done: 2 }, { group: 'B', total: 2, done: 1 }];
  const text = buildShareText(rows, teams, 3, 1, groupCounts);

  expect(text).toContain('*Week 2*: Completed');
  expect(text).not.toContain('Court Masters def.');
  expect(text).not.toContain('Rally Squad def.');
});

test('a week with a pending match lists only the pending team-vs-team pairing, not completed results', () => {
  const rows = buildFixtureRows(schedule, matches, teams);
  const groupCounts = [{ group: 'A', total: 2, done: 2 }, { group: 'B', total: 2, done: 1 }];
  const text = buildShareText(rows, teams, 3, 1, groupCounts);

  expect(text).toContain('*Week 1*: 1/2 completed');
  expect(text).toContain('Pending: Mega Lions vs Karna\'s Crusaders');
  expect(text).not.toContain('Chill Super Kings def.'); // week 1's completed match isn't detailed, just counted
  expect(text).toContain('3/4 matches completed');
});

test('share text strips emoji from pending team names — WhatsApp Web mangles them into replacement characters', () => {
  const emojiTeams = {
    ...teams,
    t3: { ...teams.t3, name: 'Mega Lions 🦁' },
    t4: { ...teams.t4, name: "Karna's Crusaders ⚔️" }
  };
  const rows = buildFixtureRows(schedule, matches, emojiTeams);
  const text = buildShareText(rows, emojiTeams, 3, 1, [{ group: 'A', total: 2, done: 2 }, { group: 'B', total: 2, done: 1 }]);

  expect(text).toContain("Pending: Mega Lions vs Karna's Crusaders");
  expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
});

test('stripEmoji removes emoji and pictographs but keeps normal text intact', () => {
  expect(stripEmoji('Chill Super Kings 👑❄️')).toBe('Chill Super Kings');
  expect(stripEmoji("Karna's Crusaders ⚔️")).toBe("Karna's Crusaders");
  expect(stripEmoji('Plain Team Name')).toBe('Plain Team Name');
});
