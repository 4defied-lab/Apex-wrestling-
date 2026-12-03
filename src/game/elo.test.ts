import { describe, expect, it } from '@jest/globals';

import { expectedScore, nextElo, openingElo } from './elo';

describe('elo', () => {
  it('rates a stronger stat line higher out of the gate', () => {
    const strong = openingElo({ power: 90, agility: 90, technique: 90, micSkill: 90 });
    const weak = openingElo({ power: 40, agility: 40, technique: 40, micSkill: 40 });
    expect(strong).toBeGreaterThan(weak);
  });

  it('gives the favorite a higher expected score', () => {
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5);
    expect(expectedScore(1000, 1200)).toBeLessThan(0.5);
    expect(expectedScore(1100, 1100)).toBeCloseTo(0.5, 5);
  });

  it('moves the winner up and the loser down by the same amount', () => {
    const winner = nextElo(1000, 1000, 1);
    const loser = nextElo(1000, 1000, 0);
    expect(winner).toBeGreaterThan(1000);
    expect(loser).toBeLessThan(1000);
    expect(winner - 1000).toBe(1000 - loser);
  });

  it('treats a draw as a half score', () => {
    expect(nextElo(1000, 1000, 0.5)).toBe(1000);
    expect(nextElo(1200, 1000, 0.5)).toBeLessThan(1200);
  });
});
