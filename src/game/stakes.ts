/** Cash that has to be on the table before any bell. */
export const DEFAULT_STAKE = 50;
export const MIN_STAKE = 50;

export function canAfford(cash: number, stake: number): { ok: true } | { ok: false; message: string } {
  if (!Number.isInteger(stake) || stake < MIN_STAKE) {
    return { ok: false, message: `The minimum stake is ${MIN_STAKE} cash.` };
  }
  if (cash < stake) {
    return { ok: false, message: `You need ${stake} cash on the table. You have ${cash}.` };
  }
  return { ok: true };
}

/**
 * Net cash change for the player.
 * Both sides stake the same amount. The winner takes the opponent's stake on top of the booking purse.
 * A draw refunds the stake and pays the draw purse. A loss forfeits the stake and pays no purse.
 */
export function stakeSettlement(outcome: 'win' | 'loss' | 'draw', stake: number, purse: number): number {
  if (outcome === 'win') return purse + stake;
  if (outcome === 'draw') return purse;
  return -stake;
}
