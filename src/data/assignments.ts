import type { LeagueId } from '../game/leagues';

/** Home league and starting age for every roster id. Ages are 18 or older. */
export const ROSTER_ASSIGNMENTS: Record<string, { leagueId: LeagueId; age: number }> = {
  'malachai-graves': { leagueId: 'apex', age: 36 },
  'vesper-quinn': { leagueId: 'apex', age: 29 },
  'nia-solenne': { leagueId: 'apex', age: 33 },
  'sable-quill': { leagueId: 'apex', age: 34 },
  'kaden-vortex': { leagueId: 'apex', age: 28 },
  'bront-voss': { leagueId: 'apex', age: 38 },
  'rio-calder': { leagueId: 'vanguard', age: 27 },
  'hesper-dane': { leagueId: 'vanguard', age: 31 },
  'jett-marrow': { leagueId: 'vanguard', age: 26 },
  'amos-pike': { leagueId: 'vanguard', age: 32 },
  'lumen-hart': { leagueId: 'vanguard', age: 25 },
  'cassio-wren': { leagueId: 'vanguard', age: 30 },
  'petra-hollow': { leagueId: 'heartland', age: 28 },
  'odell-finch': { leagueId: 'heartland', age: 34 },
  'maris-quay': { leagueId: 'heartland', age: 24 },
  'tovin-brigg': { leagueId: 'heartland', age: 36 },
  'sera-dunn': { leagueId: 'heartland', age: 27 },
  'holt-iver': { leagueId: 'heartland', age: 29 },
  'pim-ash': { leagueId: 'yard', age: 19 },
  'nessa-crowe': { leagueId: 'yard', age: 22 },
  'cal-rusk': { leagueId: 'yard', age: 23 },
  'ione-pell': { leagueId: 'yard', age: 18 },
  'bram-solly': { leagueId: 'yard', age: 21 },
  'willa-trent': { leagueId: 'yard', age: 20 },
};
