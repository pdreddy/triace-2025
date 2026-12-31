export function leagueActions({ service, data, action, setMessage }) {
  const saveSchedule = (schedule) =>
    attempt(async () => {
      await service.setSchedule(schedule);
      setMessage('Match dates saved. Every round now has a deadline.');
    });
  function generateFixtures(tier) {
    const existing = Object.values(data?.fixtures?.[tier.id] || {});
    const replace = existing.some((f) => f.status !== 'scheduled');
    if (
      existing.length &&
      !window.confirm(
        replace
          ? `Replace the ${tier.name} schedule? All of its submitted and final results will be deleted.`
          : `Create a new ${tier.name} schedule? The current fixtures will be replaced.`,
      )
    )
      return;
    return action(async () => {
      const result = await service.generateFixtures({ tierId: tier.id, replace });
      setMessage(`${tier.name}: ${result.fixtures} fixtures over ${result.rounds} rounds created.`);
    });
  }
  // Like action(), but reports whether it succeeded so a form can keep or clear its draft.
  async function attempt(fn) {
    let ok = false;
    await action(async () => {
      await fn();
      ok = true;
    });
    return ok;
  }
  function createPlayoffs(tier, seeds, hasResults) {
    if (hasResults && !window.confirm(`Replace the ${tier.name} playoffs? Their results will be deleted.`)) return;
    return attempt(async () => {
      await service.generatePlayoffs({ tierId: tier.id, seeds });
      setMessage(`${tier.name} playoffs created.`);
    });
  }
  const saveRules = async (rules) => {
    let saved = null;
    await attempt(async () => {
      const r = await service.saveLeagueRules(rules);
      saved = r || {};
      setMessage(
        `League rules saved. Rules cards, standings and playoffs now use them.${r?.promoted?.length ? ` Moved up from the waitlist: ${r.promoted.map((p) => `${p.captainFirstName}’s team`).join(', ')}. Message them on WhatsApp.` : ''}`,
      );
    });
    return saved;
  };
  const renameSeason = (name) =>
    attempt(async () => {
      await service.manageSeason({ action: 'rename', name });
      setMessage('Season renamed.');
    });
  const archiveSeason = (name, confirm) =>
    attempt(async () => {
      await service.manageSeason({ action: 'archive', name, confirm });
      setMessage(`Season saved to the history. ${name} has started; registration is open to new teams.`);
    });
  function review(tierId, fixtureId, approve) {
    return action(async () => {
      await service.reviewResult({ tierId, fixtureId, approve });
      setMessage(
        approve
          ? 'Result approved. Standings are updated.'
          : 'Submission rejected. The captains can submit again.',
      );
    });
  }
  return { saveSchedule, generateFixtures, createPlayoffs, saveRules, renameSeason, archiveSeason, review };
}
