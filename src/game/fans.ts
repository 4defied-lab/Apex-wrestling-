import type { LeagueId } from './leagues';

/**
 * Sunday standing score.
 * One fan is worth 1/50 of an Elo point, so 5,000 fans tie a 100-point rating gap
 * and a beloved wrestler can be promoted without being the highest rated.
 */
export const FAN_ELO_DIVISOR = 50;

export function standingScore(elo: number, fans: number): number {
  return elo + Math.max(0, fans) / FAN_ELO_DIVISOR;
}

export function applyFanDelta(current: number, delta: number): number {
  return Math.max(0, Math.round(current + delta));
}

/** Cheers above boos add fans. A sour crowd takes them away. */
export function fanDeltaForPromo(cheers: number, boos: number): number {
  return Math.round((cheers - boos) * 8);
}

export function fanDeltaForMatch(input: {
  outcome: 'win' | 'loss' | 'draw';
  titleWon: boolean;
  finishersLanded: number;
  reversals: number;
  bigSpots: number;
}): number {
  const outcomeDelta = input.outcome === 'win' ? 150 : input.outcome === 'draw' ? 20 : -60;
  const titleDelta = input.titleWon ? 500 : 0;
  const spotDelta = input.finishersLanded * 40 + input.reversals * 20 + input.bigSpots * 15;
  return outcomeDelta + titleDelta + spotDelta;
}

/** The other side of the result, without the winner's spot bonuses. */
export function opponentFanDelta(outcome: 'win' | 'loss' | 'draw'): number {
  if (outcome === 'win') return -40;
  if (outcome === 'loss') return 80;
  return 10;
}

export function seedFans(id: string, leagueId: LeagueId): number {
  const base = leagueId === 'apex' ? 80000 : leagueId === 'vanguard' ? 18000 : leagueId === 'heartland' ? 5000 : 800;
  const spread = leagueId === 'apex' ? 40000 : leagueId === 'vanguard' ? 8000 : leagueId === 'heartland' ? 2500 : 700;
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 33 + id.charCodeAt(index)) >>> 0;
  return base + (hash % spread);
}

export const PLAYER_START_FANS = 400;
