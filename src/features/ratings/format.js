const signed = (v) => (Math.abs(v) < 0.005 ? '0.00' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`);
const pair = (a, b) => `${Number.isFinite(a) ? a.toFixed(2) : '—'} / ${Number.isFinite(b) ? b.toFixed(2) : '—'}`;
const clubName = (id) => ({ koc: 'KOC', triace: 'Triace', ladder: 'Ladder' })[id] || id;

export { signed, clubName, pair };
