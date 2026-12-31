function Points({ label, a, b, onA, onB, homeName, awayName, max = 99 }) {
  return (
    <span className="score-pair">
      <input
        type="number"
        inputMode="numeric"
        min="0"
        max={max}
        aria-label={`${label} ${homeName}`}
        value={a}
        onChange={(e) => onA(e.target.value)}
      />
      <span aria-hidden="true">–</span>
      <input
        type="number"
        inputMode="numeric"
        min="0"
        max={max}
        aria-label={`${label} ${awayName}`}
        value={b}
        onChange={(e) => onB(e.target.value)}
      />
    </span>
  );
}

// One set (or pro set): the games, plus tiebreak points when the score needs them.
function SetRow({ label, value, onChange, tbAt, games, homeName, awayName }) {
  const hi = Math.max(Number(value.a), Number(value.b)),
    lo = Math.min(Number(value.a), Number(value.b));
  const needsTiebreak = value.a !== '' && value.b !== '' && hi === games && lo === tbAt;
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className="set-row">
      <span className="set-label">{label}</span>
      <Points
        label={label}
        a={value.a}
        b={value.b}
        onA={(a) => set({ a })}
        onB={(b) => set({ b })}
        homeName={homeName}
        awayName={awayName}
        max={games}
      />
      {needsTiebreak && (
        <span className="tiebreak-entry">
          tiebreak{' '}
          <Points
            label={`${label} tiebreak`}
            a={value.ta}
            b={value.tb}
            onA={(ta) => set({ ta })}
            onB={(tb) => set({ tb })}
            homeName={homeName}
            awayName={awayName}
          />
        </span>
      )}
    </div>
  );
}

export { SetRow, Points };
