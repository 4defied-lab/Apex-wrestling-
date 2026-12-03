import { describe, expect, it } from '@jest/globals';

import { canAfford, DEFAULT_STAKE, stakeSettlement } from './stakes';

describe('stakes', () => {
  it('blocks a bell the player cannot afford', () => {
    const blocked = canAfford(40, DEFAULT_STAKE);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.message).toContain('50');
    expect(canAfford(50, 50).ok).toBe(true);
    expect(canAfford(80, 40).ok).toBe(false);
  });

  it('pays the opponent stake to the winner and takes it from the loser', () => {
    expect(stakeSettlement('win', 50, 750)).toBe(800);
    expect(stakeSettlement('loss', 50, 150)).toBe(-50);
    expect(stakeSettlement('draw', 50, 350)).toBe(350);
  });
});
