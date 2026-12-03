import { describe, expect, it } from '@jest/globals';

import { profileFor } from './people';
import { createInitialState } from '../state/initialState';
import { advanceCareer } from './calendar';
import {
  applyFanDelta,
  fanDeltaForMatch,
  fanDeltaForPromo,
  FAN_ELO_DIVISOR,
  seedFans,
  standingScore,
} from './fans';

describe('fans', () => {
  it('grows on a win, a title, and spots, and shrinks when the crowd boos', () => {
    const win = fanDeltaForMatch({
      outcome: 'win',
      titleWon: true,
      finishersLanded: 1,
      reversals: 1,
      bigSpots: 2,
    });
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
    const start = createInitialState(Date.UTC(2026, 11, 5));
    start.gameDate = '2026-12-05';
    const popular = 'pim-ash';
    const rated = 'ione-pell';
    const dud = 'maris-quay';
    start.elo = { ...start.elo, [popular]: 900, [rated]: 2000, [dud]: 100 };
    start.rosterFans = { ...start.rosterFans, [popular]: 200000, [rated]: 0, [dud]: 0 };
    const stepped = advanceCareer(clockFrom(start), '2026-12-06');
    expect(stepped.seats[popular]?.leagueId).toBe('heartland');
    expect(stepped.seats[rated]?.leagueId).toBe('yard');
    expect(stepped.seats[dud]?.leagueId).toBe('yard');
  });

  it('marks the current champion and leaves the rest unmarked', () => {
    const state = createInitialState(1);
    expect(profileFor(state, 'malachai-graves')?.champion).toBe(true);
    expect(profileFor(state, 'willa-trent')?.champion).toBe(true);
    expect(profileFor(state, 'pim-ash')?.champion).toBe(false);
  });

  it('seeds the roster with different fan counts by league', () => {
    const apex = seedFans('malachai-graves', 'apex');
    const yard = seedFans('pim-ash', 'yard');
    expect(apex).toBeGreaterThan(yard);
    expect(seedFans('kaden-vortex', 'apex')).not.toBe(seedFans('sable-quill', 'apex'));
  });
});

function clockFrom(state: ReturnType<typeof createInitialState>) {
  return {
    gameDate: state.gameDate,
    playerAge: state.playerAge,
    playerLeague: state.playerLeague,
    seats: state.rosterSeats,
    elo: state.elo,
    fans: { ...state.rosterFans, [state.wrestler.id]: state.playerFans },
    titleHolders: state.titleHolders,
    playerId: state.wrestler.id,
  };
}
