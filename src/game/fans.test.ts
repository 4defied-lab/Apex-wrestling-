import { describe, expect, it } from '@jest/globals';

import { promoteAll } from './leagues';
import { applyFanDelta, fanDeltaForMatch, fanDeltaForPromo, FAN_ELO_DIVISOR, standingScore } from './fans';

describe('fans', () => {
  it('grows on a win, a title, and spots, and shrinks when the crowd boos', () => {
    const win = fanDeltaForMatch({ outcome: 'win', titleWon: true, finishersLanded: 1, reversals: 1, bigSpots: 2 });
    expect(win).toBe(150 + 500 + 40 + 20 + 30);
    expect(fanDeltaForMatch({ outcome: 'loss', titleWon: false, finishersLanded: 0, reversals: 0, bigSpots: 0 })).toBeLessThan(0);
    expect(fanDeltaForPromo(70, 30)).toBeGreaterThan(0);
    expect(fanDeltaForPromo(20, 80)).toBeLessThan(0);
    expect(applyFanDelta(10, -40)).toBe(0);
  });

  it('weights fans into the standing score', () => {
    expect(standingScore(1000, 5000)).toBe(1000 + 5000 / FAN_ELO_DIVISOR);
  });

  it('promotes a high-fan wrestler ahead of a higher Elo', () => {
    const moved = promoteAll(
      {
        popular: { age: 22, leagueId: 'yard' },
        rated: { age: 24, leagueId: 'yard' },
        anchor: { age: 28, leagueId: 'heartland' },
        dud: { age: 30, leagueId: 'heartland' },
      },
      { popular: 900, rated: 2000, anchor: 1500, dud: 100 },
      { popular: 200000, rated: 0, anchor: 0, dud: 0 },
    );
    expect(moved.seats.popular.leagueId).toBe('heartland');
    expect(moved.seats.rated.leagueId).toBe('yard');
    expect(moved.seats.dud.leagueId).toBe('yard');
  });
});
