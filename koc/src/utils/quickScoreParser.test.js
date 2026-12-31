import { parseQuickScore } from './quickScoreParser';
import { validateLineScore } from './tennisScoreRules';

const teams = {
  rcb: {
    id: 'rcb',
    name: 'RCB',
    abbreviation: 'RCB',
    players: [
      { name: 'Jay Sermadevi' },
      { name: 'Kalyan Kalidindi' },
      { name: 'Jayesh Barai' },
      { name: 'Janaki Ram Kantheti' },
      { name: 'Satish K' }
    ]
  },
  posh: {
    id: 'posh',
    name: 'POSH',
    abbreviation: 'POSH',
    players: [
      { name: 'Nikhil Katakam' },
      { name: 'Vamsi Atluri' },
      { name: 'Guru Bavirisetty' },
      { name: 'Vinod Aripaka' },
      { name: 'Rajasekhar Chejerla' }
    ]
  }
};

test('doubles match tiebreak is stored as a 1-0 set with 10-point score', () => {
  const parsed = parseQuickScore(`RCB vs POSH
D1: Kalyan Kalidindi/Jayesh Barai vs Vamsi Atluri/Guru Bavirisetty 3-4(4-7), 4-3(7-5), 10-5 (won) RCB`, teams);

  expect(parsed.errors).toEqual([]);
  const line = parsed.results[0];
  expect(line.g1).toBe(7);
  expect(line.g2).toBe(7);
  expect(line.sets).toEqual([
    { set: 1, team1: 3, team2: 4, tieBreak: { team1: 4, team2: 7 } },
    { set: 2, team1: 4, team2: 3, tieBreak: { team1: 7, team2: 5 } },
    { set: 3, team1: 1, team2: 0, matchTieBreak: { team1: 10, team2: 5 } }
  ]);
  expect(validateLineScore({ label: line.label, type: line.type, sets: line.sets })).toEqual([]);
});

test('playoff 7-line paste (3 singles + 4 doubles) resolves every name against the correct team roster', () => {
  const parsed = parseQuickScore(`RCB vs POSH
S1: Jay Sermadevi vs Nikhil Katakam
4-3, 4-2 (won) RCB
S2: Kalyan Kalidindi vs Vamsi Atluri
4-1, 4-2 (won) RCB
S3: Jayesh Barai vs Guru Bavirisetty
2-4, 3-4 (won) POSH
D1: Janaki Ram Kantheti/Satish K vs Vinod Aripaka/Rajasekhar Chejerla
4-3, 1-4, 1-0 (won) RCB
D1: Janaki Ram Kantheti/Satish K vs Nikhil Katakam/Vamsi Atluri
3-4, 1-4 (won) POSH
D2: Jay Sermadevi/Kalyan Kalidindi vs Nikhil Katakam/Vamsi Atluri
0-4, 2-4 (won) POSH
D2: Jay Sermadevi/Kalyan Kalidindi vs Vinod Aripaka/Rajasekhar Chejerla
4-1, 4-2 (won) RCB`, teams);

  expect(parsed.errors).toEqual([]);
  expect(parsed.results).toHaveLength(7);
  expect(parsed.results.map(r => r.type)).toEqual(['singles', 'singles', 'singles', 'doubles', 'doubles', 'doubles', 'doubles']);
  // Every parsed name resolves to the exact canonical roster name it was typed as (no cross-team leakage).
  parsed.results.forEach(line => {
    line.players.team1.forEach(name => expect(teams.rcb.players.map(p => p.name)).toContain(name));
    line.players.team2.forEach(name => expect(teams.posh.players.map(p => p.name)).toContain(name));
  });
});

test('quick-paste rejects a player name that is not on the roster', () => {
  const parsed = parseQuickScore(`RCB vs POSH
S1: Someone Unknown vs Nikhil Katakam
4-3, 4-2 (won) RCB`, teams);

  expect(parsed.errors.some(e => e.includes('Someone Unknown') && e.includes('not found'))).toBe(true);
});

test('quick-paste auto-corrects a near-exact typo to the canonical roster name', () => {
  const parsed = parseQuickScore(`RCB vs POSH
S1: Jay Sermadev vs Nikhil Katakam
4-3, 4-2 (won) RCB`, teams);

  expect(parsed.errors).toEqual([]);
  expect(parsed.results[0].players.team1).toEqual(['Jay Sermadevi']);
  expect(parsed.corrections.some(c => c.includes('Jay Sermadev') && c.includes('Jay Sermadevi'))).toBe(true);
});

// Real KOCC vs CSK QF4 rosters/result, to prove the exact text an admin would
// paste for this playoff match parses cleanly end to end.
const playoffTeams = {
  kocc: {
    id: 'kocc',
    name: 'KOC Challengers',
    abbreviation: 'KOCC',
    players: [
      { name: 'Narayan Prasad' },
      { name: 'Karthik Ram Senthilvel' },
      { name: 'Venkat Thimmisetty' },
      { name: 'Sreekanth Bobbala' },
      { name: 'Mohamed Noufal' },
      { name: 'Tariq Hussain' },
      { name: 'Dinkar Bhardwaj' }
    ]
  },
  csk: {
    id: 'csk',
    name: 'Chill Super Kings',
    abbreviation: 'CSK',
    players: [
      { name: 'Anand Krishnamurthy' },
      { name: 'Karthik Kumaresan' },
      { name: 'Jitin Jaitly' },
      { name: 'Anshul Goyal' },
      { name: 'Prashanth Jayantha Kumar' },
      { name: 'Hariprashanth Ganapathy' },
      { name: 'Raj Chava' }
    ]
  }
};

test('real QF4 KOCC vs CSK paste (real roster names) parses all 7 lines cleanly', () => {
  const parsed = parseQuickScore(`KOCC vs CSK

S1: Tariq Hussain vs Jitin Jaitly
4-3, 4-3 (won) KOCC

S2: Venkat Thimmisetty vs Prashanth Jayantha Kumar
4-3, 4-3 (won) KOCC

S3: Sreekanth Bobbala vs Anshul Goyal
4-3, 4-3 (won) KOCC

D1: Dinkar Bhardwaj/Mohamed Noufal vs Hariprashanth Ganapathy/Karthik Kumaresan
4-3, 4-3 (won) KOCC

D1: Dinkar Bhardwaj/Mohamed Noufal vs Anand Krishnamurthy/Raj Chava
4-3, 4-3 (won) KOCC

D2: Narayan Prasad/Karthik Ram Senthilvel vs Anand Krishnamurthy/Raj Chava
4-3, 4-3 (won) KOCC

D2: Narayan Prasad/Karthik Ram Senthilvel vs Hariprashanth Ganapathy/Karthik Kumaresan
4-3, 4-3 (won) KOCC

Final: KOCC won 3-2.`, playoffTeams);

  expect(parsed.errors).toEqual([]);
  expect(parsed.team1.abbreviation).toBe('KOCC');
  expect(parsed.team2.abbreviation).toBe('CSK');
  expect(parsed.results).toHaveLength(7);
  // Every court is a straight-sets (4-3, 4-3) result won by KOCC in this pasted scorecard.
  expect(parsed.results.every(r => r.g1 === 8 && r.g2 === 6 && r.winnerTeamNum === 1)).toBe(true);
  const courtsWonKocc = parsed.results.filter(r => r.winnerTeamNum === 1).length;
  const courtsWonCsk = parsed.results.filter(r => r.winnerTeamNum === 2).length;
  expect(courtsWonKocc).toBe(7);
  expect(courtsWonCsk).toBe(0);
});

test('quick-paste rejects a real player entered under the wrong team', () => {
  // Nikhil Katakam is on POSH's roster, not RCB's -- typing him as an RCB player must fail.
  const parsed = parseQuickScore(`RCB vs POSH
S1: Nikhil Katakam vs Jay Sermadevi
4-3, 4-2 (won) RCB`, teams);

  expect(parsed.errors.some(e => e.includes('Nikhil Katakam') && e.includes('not found in RCB'))).toBe(true);
});
