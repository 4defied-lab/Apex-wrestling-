import { describe, expect, it } from '@jest/globals';

import { TITLES } from './titles';
import { advanceCareer, sundaysCrossed, type CareerClock } from './calendar';

describe('Sunday calendar', () => {
  it('counts Sundays after the saved date, including a catch-up stretch', () => {
    expect(sundaysCrossed('2026-12-05', '2026-12-06')).toBe(1);
    expect(sundaysCrossed('2026-12-06', '2026-12-06')).toBe(0);
    expect(sundaysCrossed('2026-11-20', '2026-12-06')).toBe(3);
  });

  it('ages every wrestler once per Sunday and can promote the player', () => {
    const clock = sample();
    clock.gameDate = '2026-12-05';
    clock.playerAge = 18;
    clock.playerLeague = 'yard';
    clock.elo.player = 9000;
    const stepped = advanceCareer(clock, '2026-12-06');
    expect(stepped.sundays).toBe(1);
    expect(stepped.playerAge).toBe(19);
    expect(stepped.seats.yardLow.age).toBe(21);
    expect(stepped.playerLeague).toBe('heartland');
  });
});

function sample(): CareerClock {
  const titleHolders = Object.fromEntries(TITLES.map((title) => [title.id, 'heartHigh'])) as CareerClock['titleHolders'];
  return {
    gameDate: '2026-12-05',
    playerAge: 18,
    playerLeague: 'yard',
    playerId: 'player',
    seats: {
      yardLow: { age: 20, leagueId: 'yard' },
      heartLow: { age: 24, leagueId: 'heartland' },
      heartHigh: { age: 30, leagueId: 'heartland' },
    },
    elo: { player: 1000, yardLow: 1000, heartLow: 1000, heartHigh: 1000 },
    fans: { player: 0, yardLow: 0, heartLow: 0, heartHigh: 0 },
    titleHolders,
  };
}
