import { standingScore } from './fans';

export const LEAGUE_IDS = ['apex', 'vanguard', 'heartland', 'yard'] as const;

export type LeagueId = (typeof LEAGUE_IDS)[number];

export interface LeagueDefinition {
  id: LeagueId;
  name: string;
  tier: number;
  show: string;
}

/** Top of the card down to the developmental yard. */
export const LEAGUES: readonly LeagueDefinition[] = [
  { id: 'apex', name: 'Ringlox Circuit', tier: 1, show: 'Circuit Grandstand' },
  { id: 'vanguard', name: 'Vanguard League', tier: 2, show: 'Vanguard Showcase' },
  { id: 'heartland', name: 'Heartland Loop', tier: 3, show: 'Heartland Fair' },
  { id: 'yard', name: 'The Yard', tier: 4, show: 'Yard Night' },
];

/** How many wrestlers move across each boundary on a Sunday. */
export const PROMOTION_SLOTS = 1;

export const PLAYER_START_LEAGUE: LeagueId = 'yard';

export function leagueById(id: LeagueId): LeagueDefinition {
  return LEAGUES.find((league) => league.id === id) ?? LEAGUES[LEAGUES.length - 1];
}

export function leagueAbove(id: LeagueId): LeagueId | null {
  const index = LEAGUE_IDS.indexOf(id);
  return index > 0 ? LEAGUE_IDS[index - 1] : null;
}

/** Your league, plus the neighbours when fewer than two of you are online. */
export function reachableLeagues(home: LeagueId, onlineInHome: number): LeagueId[] {
  if (onlineInHome >= 2) return [home];
  const near = [leagueAbove(home), leagueBelow(home)].filter((id): id is LeagueId => id !== null);
  return [home, ...near];
}

export function leagueBelow(id: LeagueId): LeagueId | null {
  const index = LEAGUE_IDS.indexOf(id);
  return index >= 0 && index < LEAGUE_IDS.length - 1 ? LEAGUE_IDS[index + 1] : null;
}

export interface Seat {
  age: number;
  leagueId: LeagueId;
}

/**
 * One Sunday of promotion and relegation.
 * Standings are Elo plus fans / 50. Across each boundary, the bottom of the
 * higher league swaps with the top of the lower league. Ringlox Circuit has no promotion.
 * The Yard has no relegation. Moves are decided before any swap.
 */
export function promoteAndRelegate(
  seats: Record<string, Seat>,
  elo: Record<string, number>,
  fans: Record<string, number>,
  playerId: string,
  playerLeague: LeagueId,
): { seats: Record<string, Seat>; playerLeague: LeagueId; moves: { id: string; from: LeagueId; to: LeagueId }[] } {
  const next: Record<string, Seat> = {};
  for (const [id, seat] of Object.entries(seats)) next[id] = { ...seat };
  let nextPlayer = playerLeague;
  const planned = new Map<string, LeagueId>();

  for (let index = 0; index < LEAGUE_IDS.length - 1; index += 1) {
    const upper = LEAGUE_IDS[index];
    const lower = LEAGUE_IDS[index + 1];
    const upperIds = membersOf(upper, seats, playerId, playerLeague);
    const lowerIds = membersOf(lower, seats, playerId, playerLeague);
    if (upperIds.length < 2 || lowerIds.length < 2) continue;
    const down = byStanding(upperIds, elo, fans)[upperIds.length - 1];
    const up = byStanding(lowerIds, elo, fans)[0];
    if (!down || !up || down === up || planned.has(down) || planned.has(up)) continue;
    planned.set(down, lower);
    planned.set(up, upper);
  }

  const moves: { id: string; from: LeagueId; to: LeagueId }[] = [];
  for (const [id, leagueId] of planned) {
    const from = id === playerId ? playerLeague : seats[id]?.leagueId ?? leagueId;
    if (id === playerId) nextPlayer = leagueId;
    else if (next[id]) next[id] = { ...next[id], leagueId };
    moves.push({ id, from, to: leagueId });
  }

  return { seats: next, playerLeague: nextPlayer, moves };
}

export function membersOf(
  leagueId: LeagueId,
  seats: Record<string, Seat>,
  playerId: string,
  playerLeague: LeagueId,
): string[] {
  const ids = Object.entries(seats)
    .filter(([, seat]) => seat.leagueId === leagueId)
    .map(([id]) => id);
  if (playerLeague === leagueId) ids.push(playerId);
  return ids;
}

/** Same Sunday swap as `promoteAndRelegate`, with every wrestler already in `seats`. */
export function promoteAll(
  seats: Record<string, Seat>,
  elo: Record<string, number>,
  fans: Record<string, number>,
): { seats: Record<string, Seat>; moves: { id: string; from: LeagueId; to: LeagueId }[] } {
  const next: Record<string, Seat> = {};
  for (const [id, seat] of Object.entries(seats)) next[id] = { ...seat };
  const planned = new Map<string, LeagueId>();
  for (let index = 0; index < LEAGUE_IDS.length - 1; index += 1) {
    const upper = LEAGUE_IDS[index];
    const lower = LEAGUE_IDS[index + 1];
    const upperIds = Object.entries(seats)
      .filter(([, seat]) => seat.leagueId === upper)
      .map(([id]) => id);
    const lowerIds = Object.entries(seats)
      .filter(([, seat]) => seat.leagueId === lower)
      .map(([id]) => id);
    if (upperIds.length < 2 || lowerIds.length < 2) continue;
    const down = byStanding(upperIds, elo, fans)[upperIds.length - 1];
    const up = byStanding(lowerIds, elo, fans)[0];
    if (!down || !up || down === up || planned.has(down) || planned.has(up)) continue;
    planned.set(down, lower);
    planned.set(up, upper);
  }
  const moves: { id: string; from: LeagueId; to: LeagueId }[] = [];
  for (const [id, leagueId] of planned) {
    const from = seats[id]?.leagueId ?? leagueId;
    if (next[id]) next[id] = { ...next[id], leagueId };
    moves.push({ id, from, to: leagueId });
  }
  return { seats: next, moves };
}

function byStanding(ids: string[], elo: Record<string, number>, fans: Record<string, number>): string[] {
  return [...ids].sort(
    (a, b) => standingScore(elo[b] ?? 0, fans[b] ?? 0) - standingScore(elo[a] ?? 0, fans[a] ?? 0) || a.localeCompare(b),
  );
}
