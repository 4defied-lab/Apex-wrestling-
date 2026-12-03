import type { LeagueId } from '../game/leagues';
import type { RecordBook } from '../state/types';

/** Opening career marks for the roster, before the player has wrestled them. */
export const OPENING_RECORDS: Record<string, RecordBook> = {
  'kaden-vortex': { wins: 18, losses: 7, draws: 1 },
  'malachai-graves': { wins: 24, losses: 4, draws: 0 },
  'sable-quill': { wins: 16, losses: 8, draws: 2 },
  'rio-calder': { wins: 15, losses: 9, draws: 1 },
  'bront-voss': { wins: 13, losses: 11, draws: 2 },
  'nia-solenne': { wins: 17, losses: 6, draws: 1 },
  'jett-marrow': { wins: 12, losses: 10, draws: 0 },
  'hesper-dane': { wins: 14, losses: 9, draws: 1 },
  'amos-pike': { wins: 11, losses: 12, draws: 1 },
  'vesper-quinn': { wins: 19, losses: 5, draws: 0 },
};

export function openingRecordFor(id: string, leagueId: LeagueId): RecordBook {
  const known = OPENING_RECORDS[id];
  if (known) return { ...known };
  const base =
    leagueId === 'apex' ? [22, 5] : leagueId === 'vanguard' ? [14, 8] : leagueId === 'heartland' ? [9, 9] : [5, 7];
  return { wins: base[0] + (id.charCodeAt(0) % 3), losses: base[1], draws: id.length % 2 };
}
