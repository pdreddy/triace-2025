import { validateDoublesSet } from '@traice/core/scoring.js';

const PAIRS = [
  ['captain', 'ace1'],
  ['captain', 'ace2'],
  ['ace1', 'ace2'],
];

export function canEnterScore(fixture, admin, mine) {
  return Boolean(fixture.home && fixture.away && (admin || (mine && fixture.status !== 'final')));
}

const blankSet = () => ({ a: '', b: '', ta: '', tb: '' });
const blankCourt = (type) =>
  type === 'singles'
    ? blankSet()
    : type === 'super'
      ? { a: '', b: '' }
      : { sets: [blankSet(), blankSet()], third: { format: '', ...blankSet() } };
const num = (v) => (v === '' || v == null ? null : Number(v));
const toSet = (x) => ({
  home: num(x.a),
  away: num(x.b),
  ...(x.ta !== '' || x.tb !== '' ? { tiebreak: { home: num(x.ta), away: num(x.tb) } } : {}),
});
const fromSet = (x) =>
  x
    ? {
        a: String(x.home),
        b: String(x.away),
        ta: x.tiebreak ? String(x.tiebreak.home) : '',
        tb: x.tiebreak ? String(x.tiebreak.away) : '',
      }
    : blankSet();
function fromCourt(type, c) {
  if (!c) return blankCourt(type);
  if (type === 'singles') return fromSet(c.set);
  if (type === 'super') return { a: String(c.home), b: String(c.away) };
  const third =
    c.third?.format === 'matchTiebreak'
      ? { format: 'matchTiebreak', ...blankSet(), a: String(c.third.home), b: String(c.third.away) }
      : c.third?.format === 'fullSet'
        ? { format: 'fullSet', ...fromSet(c.third.set) }
        : { format: '', ...blankSet() };
  return { sets: c.sets.map(fromSet), third };
}
const splitSets = (sets) => {
  const [x, y] = sets.map((set) => validateDoublesSet(toSet(set)).winner);
  return !!x && !!y && x !== y;
};
function toCourt(type, v) {
  if (type === 'singles') return { type, set: toSet(v) };
  if (type === 'super') return { type, home: num(v.a), away: num(v.b) };
  const split = splitSets(v.sets),
    t = v.third;
  const third = !split
    ? null
    : t.format === 'matchTiebreak'
      ? { format: 'matchTiebreak', home: num(t.a), away: num(t.b) }
      : t.format === 'fullSet'
        ? { format: 'fullSet', set: toSet(t) }
        : { format: '' };
  return { type, sets: v.sets.map(toSet), ...(third ? { third } : {}) };
}

export { PAIRS, splitSets, fromCourt, toCourt };
