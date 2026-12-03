export function matchPurse(
  outcome: 'win' | 'loss' | 'draw',
  playerElo: number,
  opponentElo: number,
): number {
  if (outcome === 'win') return 750 + Math.max(0, Math.round((opponentElo - playerElo) / 5));
  if (outcome === 'draw') return 350;
  return 150;
}
