// Maps team abbreviation → logo file in /logos/teams/
// Falls back to a generated initials avatar if no logo found.
const TEAM_LOGO_MAP = {
  RR: '/koc/logos/teams/RR.svg',
  KC: '/koc/logos/teams/KC.svg',
  SK: '/koc/logos/teams/SK.svg',
  KOCCH: '/koc/logos/teams/KOCCH.svg',
  RS: '/koc/logos/teams/RS.svg',
  POSH: '/koc/logos/teams/POSH.svg',
  CT: '/koc/logos/teams/CT.svg',
  ML: '/koc/logos/teams/ML.svg',
  CC: '/koc/logos/teams/CC.svg',
  RCB: '/koc/logos/teams/RCB.svg',
  VV: '/koc/logos/teams/VV.svg',
  DC: '/koc/logos/teams/DC.svg',
  BB: '/koc/logos/teams/BB.svg',
  DD: '/koc/logos/teams/DD.svg',
  CSK: '/koc/logos/teams/CSK.svg',
  CM: '/koc/logos/teams/CM.svg',
};

export function getTeamLogoUrl(abbreviation) {
  if (!abbreviation) return null;
  return TEAM_LOGO_MAP[abbreviation.toUpperCase()] || null;
}
