import { SetRow, Points } from './SetRow.jsx';
import { splitSets } from './model.js';

function CourtEntry({ court, value, onChange, homeName, awayName }) {
  const names = { homeName, awayName };
  if (court.type === 'singles')
    return <SetRow label="Pro set" value={value} onChange={onChange} tbAt={7} games={8} {...names} />;
  if (court.type === 'super')
    return (
      <div className="set-row">
        <span className="set-label">10-point tiebreak</span>
        <Points
          label="Tiebreak"
          a={value.a}
          b={value.b}
          onA={(a) => onChange({ ...value, a })}
          onB={(b) => onChange({ ...value, b })}
          {...names}
        />
      </div>
    );
  const setAt = (i, v) => onChange({ ...value, sets: value.sets.map((x, k) => (k === i ? v : x)) });
  const t = value.third,
    split = splitSets(value.sets);
  return (
    <>
      {value.sets.map((set, i) => (
        <SetRow
          key={i}
          label={`Set ${i + 1}`}
          value={set}
          onChange={(v) => setAt(i, v)}
          tbAt={3}
          games={4}
          {...names}
        />
      ))}
      {split && (
        <div className="set-row">
          <label className="set-label">
            Third set
            <select
              aria-label={`${court.label} third-set format`}
              value={t.format}
              onChange={(e) => onChange({ ...value, third: { ...t, format: e.target.value } })}
            >
              <option value="">Choose format…</option>
              <option value="matchTiebreak">10-point match tiebreak</option>
              <option value="fullSet">Full set</option>
            </select>
          </label>
          {t.format === 'matchTiebreak' && (
            <Points
              label="Match tiebreak"
              a={t.a}
              b={t.b}
              onA={(a) => onChange({ ...value, third: { ...t, a } })}
              onB={(b) => onChange({ ...value, third: { ...t, b } })}
              {...names}
            />
          )}
          {t.format === 'fullSet' && (
            <SetRow
              label="Third set"
              value={t}
              onChange={(v) => onChange({ ...value, third: { format: 'fullSet', ...v } })}
              tbAt={3}
              games={4}
              {...names}
            />
          )}
        </div>
      )}
    </>
  );
}

export { CourtEntry };
