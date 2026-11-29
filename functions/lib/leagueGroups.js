// Team ratings are stored in hundredths, like the rest of Traice's UTR data.
export const leagueGroups = [
  {
    name: 'Group A',
    teams: [
      ['Yogesh Dhadge', 1905],
      ['Durga Kalavakolanu', 1617],
      ['Vinod Aripaka', 1603],
      ['Anand Krishnamurthy', 1593],
      ['Ritesh Kumar', 1400],
      ['Ratnesh Sinha', 1358],
      ['Vidya Sagar Reddy', 1342],
      ['Bharath Sunku', 1222],
      ['Vikas Reddy', 1200]
    ]
  },
  {
    name: 'Group B',
    teams: [
      ['Rajib Sarkar', 1837],
      ['Vivekvardhan Mereddy', 1798],
      ['Sankara Lakshmanan', 1692],
      ['Karthik Ragunathan', 1520],
      ['Anshul Goyal', 1390],
      ['UMA Vommi', 1380],
      ['Kalam Shaik', 1304],
      ['Trinadh Cheepilla', 1288],
      ['Mayur Patel', 1200]
    ]
  }
];

export const groupIds = ['group-a', 'group-b'];

export function groupRoster(groupId) {
  const index = groupIds.indexOf(groupId);
  return (leagueGroups[index]?.teams || []).map(([name, combinedUtr], slot) => ({
    teamId: `${groupId}-${slot + 1}`, name, captainFirstName: name, combinedUtr, groupSlot: true
  }));
}

export function publishedAceNames(registration, settings) {
  if (settings?.aceNameMaskingEnabled !== false || registration?.rulesAccepted !== true) return {};
  return {
    ...(registration.ace1?.fullName && { ace1Name: registration.ace1.fullName }),
    ...(registration.ace2?.fullName && { ace2Name: registration.ace2.fullName })
  };
}

function groupAceNames(state, groupId, teamId, linked) {
  if (linked) return publishedAceNames(state.registrations?.[linked], state.settings);
  if (state.settings?.aceNameMaskingEnabled !== false) return {};
  return state.groupRosterDrafts?.[groupId]?.[teamId] || {};
}

// The group may contain waitlisted teams that have no full public tier record.
export function syncGroupRosterNames(state) {
  for (const id of groupIds) {
    const schedule = state?.schedules?.[id];
    if (!schedule) continue;
    const names = Object.fromEntries(groupRoster(id).flatMap(({ teamId }) => {
      const published = groupAceNames(state, id, teamId, schedule.registrations?.[teamId]);
      return Object.keys(published).length ? [[teamId, published]] : [];
    }));
    if (Object.keys(names).length) schedule.rosterNames = names;
    else delete schedule.rosterNames;
  }
}

export function groupTeamIndex(state) {
  const registered = new Map(Object.values(state.tiers || {}).flatMap(tier => Object.entries(tier.teams || {})));
  return new Map(groupIds.flatMap(id => groupRoster(id).map(team => {
    const schedule = state.schedules?.[id];
    const linked = schedule?.registrations?.[team.teamId];
    const { ace1Name, ace2Name, ...tierTeam } = registered.get(linked) || {};
    const names = state.settings?.aceNameMaskingEnabled !== false ? {} :
      state.registrations || state.groupRosterDrafts ? groupAceNames(state, id, team.teamId, linked) :
        schedule?.rosterNames?.[team.teamId] || { ace1Name, ace2Name };
    return [team.teamId, { ...tierTeam, ...team, ...names, registrationId: linked }];
  })));
}
