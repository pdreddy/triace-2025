function TierOption({ value, tone, title, detail, eligibility, art, selected, disabled, onSelect }) {
  return (
    <label className={`tier-option ${tone}${selected ? ' selected' : ''}`}>
      <input type="checkbox" value={value} disabled={disabled} checked={selected} onChange={onSelect} />
      {art && <img className="tier-option-art" src={art} alt="" />}
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
        {eligibility && <em className={`tier-eligibility${disabled ? ' unavailable' : ''}`}>{eligibility}</em>}
      </span>
    </label>
  );
}

export { TierOption };
