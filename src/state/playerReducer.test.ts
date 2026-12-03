import { describe, expect, it } from '@jest/globals';

import { ENERGY_REGEN_MS, TRAIN_COST } from '../game/energy';
import { createInitialState } from './initialState';
import { playerReducer } from './playerReducer';

const NOW = 1_700_000_000_000;

describe('player reducer', () => {
  it('spends 10 energy and raises the trained stat by one', () => {
    const start = createInitialState(NOW);
    const power = start.wrestler.stats.power;
    const next = playerReducer(start, { type: 'train', stat: 'power', now: NOW });
    expect(next.energy).toBe(start.energy - TRAIN_COST);
    expect(next.wrestler.stats.power).toBe(power + 1);
    expect(next.wrestler.stats.agility).toBe(start.wrestler.stats.agility);
  });

  it('blocks training when energy is short and leaves the stat alone', () => {
    const start = { ...createInitialState(NOW), energy: 9 };
    const next = playerReducer(start, { type: 'train', stat: 'agility', now: NOW });
    expect(next.energy).toBe(9);
    expect(next.wrestler.stats.agility).toBe(start.wrestler.stats.agility);
  });

  it('does not raise a stat past 100 or charge energy at the cap', () => {
    const start = createInitialState(NOW);
    start.wrestler = {
      ...start.wrestler,
      stats: { ...start.wrestler.stats, technique: 100 },
    };
    const next = playerReducer(start, { type: 'train', stat: 'technique', now: NOW });
    expect(next.wrestler.stats.technique).toBe(100);
    expect(next.energy).toBe(start.energy);
  });

  it('restores energy from elapsed time before a session', () => {
    const start = { ...createInitialState(NOW), energy: 20, energyUpdatedAt: NOW };
    const later = NOW + ENERGY_REGEN_MS * 4 + 10;
    const next = playerReducer(start, { type: 'train', stat: 'micSkill', now: later });
    expect(next.energy).toBe(20 + 4 - TRAIN_COST);
    expect(next.wrestler.stats.micSkill).toBe(start.wrestler.stats.micSkill + 1);
  });

  it('records a win, pays the purse, moves Elo, and clears the promo buff', () => {
    const start = createInitialState(NOW);
    const withBuff = playerReducer(start, {
      type: 'submitPromo',
      day: '2026-12-03',
      promo: { buffs: { micSkill: 8 }, label: '+8 Mic Skill', cheers: 70, boos: 30 },
    });
    const opponentId = 'kaden-vortex';
    const beforePlayer = withBuff.elo[withBuff.wrestler.id];
    const beforeOpponent = withBuff.elo[opponentId];
    const next = playerReducer(withBuff, {
      type: 'finishMatch',
      payload: {
        opponentId,
        outcome: 'win',
        cash: 900,
        titleId: null,
        seed: 42,
        summary: 'Dirt Sheet: Nova Quell pins Kaden Vortex.',
      },
    });
    expect(next.record).toEqual({ wins: 1, losses: 0, draws: 0 });
    expect(next.cash).toBe(start.cash + 900);
    expect(next.playerFans).toBeGreaterThan(withBuff.playerFans);
    expect(next.promoBuff).toBeNull();
    expect(next.elo[next.wrestler.id]).toBeGreaterThan(beforePlayer);
    expect(next.elo[opponentId]).toBeLessThan(beforeOpponent);
    expect(next.news[0]?.text).toContain('Nova Quell');
    const again = playerReducer(next, {
      type: 'finishMatch',
      payload: {
        opponentId,
        outcome: 'win',
        cash: 900,
        titleId: null,
        seed: 42,
        summary: 'duplicate',
      },
    });
    expect(again).toBe(next);
  });

  it('awards a title on a challenge win and refuses a second promo the same day', () => {
    const start = createInitialState(NOW);
    const once = playerReducer(start, {
      type: 'submitPromo',
      day: '2026-12-03',
      promo: { buffs: { power: 4 }, label: '+4 Power', cheers: 40, boos: 60 },
    });
    const twice = playerReducer(once, {
      type: 'submitPromo',
      day: '2026-12-03',
      promo: { buffs: { power: 10 }, label: 'nope', cheers: 90, boos: 10 },
    });
    expect(twice.promoBuff?.label).toBe('+4 Power');
    const crowned = playerReducer(twice, {
      type: 'finishMatch',
      payload: {
        opponentId: 'malachai-graves',
        outcome: 'win',
        cash: 1000,
        titleId: 'apex-crown',
        seed: 7,
        summary: 'Dirt Sheet: Nova Quell takes the Apex Crown.',
      },
    });
    expect(crowned.titleHolders['apex-crown']).toBe(crowned.wrestler.id);
  });

  it('clamps a created wrestler to age 18 and ages the card on Sunday', () => {
    const start = createInitialState(1_700_000_000_000);
    start.gameDate = '2026-12-05';
    const created = playerReducer(start, {
      type: 'createWrestler',
      wrestler: start.wrestler,
      look: start.look,
      age: 16,
      newsId: 'debut',
    });
    expect(created.playerAge).toBe(18);
    const sunday = playerReducer(created, { type: 'syncCalendar', today: '2026-12-06' });
    expect(sunday.playerAge).toBe(19);
    expect(sunday.gameDate).toBe('2026-12-06');
    const sameDay = playerReducer(sunday, { type: 'syncCalendar', today: '2026-12-06' });
    expect(sameDay).toBe(sunday);
  });
});
