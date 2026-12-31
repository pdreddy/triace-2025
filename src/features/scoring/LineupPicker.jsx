import { deriveLineup } from '@traice/core/league.js';
import { teamName, playerName } from '../../components/leagueTeams';
import { GroupPlayerNames } from '../../components/LeagueGroups';
import { PAIRS } from './model.js';

function LineupPicker({ team, value, onChange, format }) {
  const lineup = value.d1 ? deriveLineup(value) : null,
    label = teamName(team);
  return (
    <fieldset className="lineup">
      <legend>{label} lineup</legend>
      {team?.groupSlot && (
        <p className="small">
          <GroupPlayerNames team={team} />
        </p>
      )}
      <label>
        Doubles 1 pair
        <select
          aria-label={`${label} Doubles 1 pair`}
          value={value.d1 ? value.d1.join('+') : ''}
          onChange={(e) => onChange({ d1: e.target.value.split('+'), d2Partner: '' })}
        >
          <option value="" disabled>
            Choose…
          </option>
          {PAIRS.map((pair) => (
            <option key={pair.join('+')} value={pair.join('+')}>
              {pair.map((r) => playerName(team, r)).join(' + ')}
            </option>
          ))}
        </select>
      </label>
      <label>
        Doubles 2 partner for {lineup ? playerName(team, lineup.third) : 'the third player'}
        <select
          aria-label={`${label} Doubles 2 partner`}
          value={value.d2Partner || ''}
          disabled={!value.d1}
          onChange={(e) => onChange({ ...value, d2Partner: e.target.value })}
        >
          <option value="" disabled>
            Choose…
          </option>
          {(value.d1 || []).map((r) => (
            <option key={r} value={r}>
              {playerName(team, r)}
            </option>
          ))}
        </select>
      </label>
      {lineup && value.d2Partner && (
        <p className="lineup-summary">
          {format.map((m) => (
            <span key={m.key}>
              <b>{m.label}</b>{' '}
              {m
                .players(deriveLineup(value))
                .map((r) => playerName(team, r))
                .join(' + ')}
            </span>
          ))}
        </p>
      )}
    </fieldset>
  );
}

// ---------- Score entry ----------
// Each court is typed as numbers for the home and away side; scoring.js decides what is valid.

export { LineupPicker };
