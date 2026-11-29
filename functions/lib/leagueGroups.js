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

export function groupTeamIndex(state) {
  const registered = new Map(Object.values(state.tiers || {}).flatMap(tier => Object.entries(tier.teams || {})));
  return new Map(groupIds.flatMap(id => groupRoster(id).map(team => {
    const linked = state.schedules?.[id]?.registrations?.[team.teamId];
    return [team.teamId, { ...registered.get(linked), ...team, registrationId: linked }];
  })));
}
