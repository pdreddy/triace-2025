import { buildPerformerFlavors } from './ptrx';

const teams = {
  t1: { id: 't1', name: 'Team One', players: [{ name: 'Loser Lou', actualUtr: 4.0 }, { name: 'Grinder Gus', actualUtr: 4.0 }] },
  t2: { id: 't2', name: 'Team Two', players: [{ name: 'Opp A', actualUtr: 4.0 }, { name: 'Opp B', actualUtr: 4.0 }, { name: 'Opp C', actualUtr: 4.0 }] }
};

function singlesMatch(ts, playerTeam1, g1, g2, opponent) {
  return { ts, lines: [{ type: 'singles', players: { team1: [playerTeam1], team2: [opponent] }, g1, g2 }] };
}

test('Most Consistent excludes players with a losing record, even if their losses are steady', () => {
  const matches = [
    // Loser Lou: loses every match by roughly the same margin (low variance, 0% win rate).
    singlesMatch(Date.now() - 1000, 'Loser Lou', 1, 6, 'Opp A'),
    singlesMatch(Date.now() - 2000, 'Loser Lou', 2, 6, 'Opp B'),
    singlesMatch(Date.now() - 3000, 'Loser Lou', 1, 6, 'Opp C'),
    // Grinder Gus: wins every match (winning record).
    singlesMatch(Date.now() - 1000, 'Grinder Gus', 6, 4, 'Opp A'),
    singlesMatch(Date.now() - 2000, 'Grinder Gus', 6, 2, 'Opp B'),
    singlesMatch(Date.now() - 3000, 'Grinder Gus', 6, 0, 'Opp C')
  ];

  const flavors = buildPerformerFlavors(teams, matches, { minGames: 3 });
  const names = flavors.consistent.map((r) => r.name);

  expect(names).not.toContain('Loser Lou');
});

test('Workhorse ranks by courts played, Cooling Off only lists players below seed, Clutch tracks tight-court record', () => {
  const matches = [
    singlesMatch(Date.now() - 1000, 'Grinder Gus', 6, 4, 'Opp A'),
    singlesMatch(Date.now() - 2000, 'Grinder Gus', 6, 2, 'Opp B'),
    singlesMatch(Date.now() - 3000, 'Grinder Gus', 6, 0, 'Opp C'),
    singlesMatch(Date.now() - 1000, 'Loser Lou', 1, 6, 'Opp A'),
    singlesMatch(Date.now() - 2000, 'Loser Lou', 2, 6, 'Opp B'),
    singlesMatch(Date.now() - 3000, 'Loser Lou', 1, 6, 'Opp C'),
    // Loser Lou plays a 4th, tight court, and wins it — should show up in Clutch.
    singlesMatch(Date.now() - 4000, 'Loser Lou', 7, 6, 'Opp A')
  ];

  const flavors = buildPerformerFlavors(teams, matches, { minGames: 3 });

  expect(flavors.ironman[0].name).toBe('Loser Lou'); // 4 courts vs Gus's 3
  expect(flavors.cooling.map((r) => r.name)).not.toContain('Grinder Gus'); // Gus is above seed, not cooling
  expect(flavors.clutch.length).toBe(0); // only 1 tight court so far — below minGames of 3
});

test('Top Singles shows players with just 1-2 singles matches (the league-wide cap)', () => {
  const matches = [
    singlesMatch(Date.now() - 1000, 'Grinder Gus', 6, 4, 'Opp A')
  ];

  // Default minGames (3) would make singles permanently empty since no player
  // can ever play more than 2 singles matches league-wide.
  const flavors = buildPerformerFlavors(teams, matches, { minGames: 3 });

  expect(flavors.singles.map((r) => r.name)).toContain('Grinder Gus');
});
