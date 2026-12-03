import { describe, expect, it } from '@jest/globals';

import { createInitialState } from '../state/initialState';
import { advanceCareer, sundaysCrossed } from './calendar';

describe('Sunday calendar', () => {
  it('counts Sundays after the saved date, including a catch-up stretch', () => {
    expect(sundaysCrossed('2026-12-05', '2026-12-06')).toBe(1);
    expect(sundaysCrossed('2026-12-06', '2026-12-06')).toBe(0);
    expect(sundaysCrossed('2026-11-20', '2026-12-06')).toBe(3);
  });

  it('ages every wrestler once per Sunday and catches up after time away', () => {
    const start = createInitialState(Date.UTC(2026, 11, 5));
    start.gameDate = '2026-11-20';
    start.playerAge = 18;
    const yardId = 'ione-pell';
    const before = start.rosterSeats[yardId]?.age ?? 18;
    const stepped = advanceCareer(clockFrom(start), '2026-12-06');
    expect(stepped.sundays).toBe(3);
    expect(stepped.playerAge).toBe(21);
    expect(stepped.seats[yardId]?.age).toBe(before + 3);
    expect(stepped.gameDate).toBe('2026-12-06');
  });

  it('promotes the top of a league and relegates the bottom on Sunday', () => {
    const start = createInitialState(Date.UTC(2026, 11, 5));
    start.gameDate = '2026-12-05';
    const star = 'pim-ash';
    const dud = 'maris-quay';
    expect(start.rosterSeats[star]?.leagueId).toBe('yard');
    expect(start.rosterSeats[dud]?.leagueId).toBe('heartland');
    start.elo = { ...start.elo, [star]: 5000, [dud]: 100 };
    const stepped = advanceCareer(clockFrom(start), '2026-12-06');
    expect(stepped.seats[star]?.leagueId).toBe('heartland');
    expect(stepped.seats[dud]?.leagueId).toBe('yard');
  });

  it('can promote the player out of The Yard', () => {
    const start = createInitialState(Date.UTC(2026, 11, 5));
    start.gameDate = '2026-12-05';
    start.playerLeague = 'yard';
    start.elo = { ...start.elo, [start.wrestler.id]: 9000 };
    const stepped = advanceCareer(clockFrom(start), '2026-12-06');
    expect(stepped.playerLeague).toBe('heartland');
    expect(stepped.playerAge).toBe(start.playerAge + 1);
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
