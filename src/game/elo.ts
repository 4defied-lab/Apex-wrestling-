import type { WrestlerStats } from '../engine/matchEngine';

/** K-factor for a singles result. Big enough that one match moves the board. */
export const ELO_K = 32;

export function openingElo(stats: WrestlerStats): number {
  const average = (stats.power + stats.agility + stats.technique + stats.micSkill) / 4;
  return Math.round(800 + average * 4);
}

export function expectedScore(rating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - rating) / 400));
}

export function nextElo(rating: number, opponentRating: number, score: number, k = ELO_K): number {
  const updated = rating + k * (score - expectedScore(rating, opponentRating));
  return Math.max(100, Math.round(updated));
}
