import { describe, expect, it } from '@jest/globals';

import { ROSTER, SAMPLE_BOUT } from '../data/roster';
import {
  simulateMatch,
  strategyBeats,
  type MatchResult,
  type Strategy,
  type Wrestler,
} from './matchEngine';

const EVENT_TYPES = ['standard', 'reversal', 'finisher', 'pinfall'] as const;

function wrestler(overrides: Partial<Wrestler> & Pick<Wrestler, 'id'>): Wrestler {
  return {
    ringName: overrides.ringName ?? overrides.id,
    nickname: overrides.nickname ?? overrides.id,
    alignment: overrides.alignment ?? 'face',
    stats: overrides.stats ?? { power: 70, agility: 70, technique: 70, micSkill: 70 },
    signatureMove: overrides.signatureMove ?? `${overrides.id} signature`,
    finisher: overrides.finisher ?? `${overrides.id} finisher`,
    strategy: overrides.strategy ?? 'aggressive_brawl',
    buffs: overrides.buffs,
    id: overrides.id,
  };
}

function tally(a: Wrestler, b: Wrestler, matches: number): { aWins: number; bWins: number; draws: number } {
  let aWins = 0;
  let bWins = 0;
  let draws = 0;
  for (let seed = 1; seed <= matches; seed += 1) {
    const first = seed % 2 === 0 ? a : b;
    const second = seed % 2 === 0 ? b : a;
    const result = simulateMatch(first, second, { seed });
    if (result.method === 'time_limit_draw') draws += 1;
    else if (result.winnerId === a.id) aWins += 1;
    else bWins += 1;
  }
  return { aWins, bWins, draws };
}

function expectBand(
  wins: number,
  losses: number,
  draws: number,
  label: string,
  minShare: number,
  maxShare: number,
): void {
  const decisive = wins + losses;
  const share = decisive === 0 ? 0 : wins / decisive;
  if (share < minShare || share > maxShare) {
    throw new Error(
      `${label}: wins ${wins}, losses ${losses}, draws ${draws}, decisive share ${share.toFixed(3)} (need ${minShare}–${maxShare})`,
    );
  }
}

function assertMatchShape(result: MatchResult, a: Wrestler, b: Wrestler): void {
  const ids = new Set([a.id, b.id]);
  expect(result.events.length).toBeGreaterThan(1);
  expect(result.events.length).toBeLessThanOrEqual(MATCH_EVENT_CAP);
  expect(result.turns).toBeGreaterThanOrEqual(1);
  expect(result.turns).toBeLessThanOrEqual(40);
  expect(result.events[0].turn).toBe(0);
  expect(result.events[0].moveCategory).toBe('bell');
  expect(result.events[result.events.length - 1].turn).toBe(result.turns);
  expect(['pinfall', 'time_limit_draw']).toContain(result.method);

  const health = new Map<string, number>([
    [a.id, 100],
    [b.id, 100],
  ]);
  let previousTurn = 0;

  for (const event of result.events) {
    expect(EVENT_TYPES).toContain(event.type);
    expect(event.turn).toBeGreaterThanOrEqual(previousTurn);
    expect(event.turn).toBeLessThanOrEqual(40);
    previousTurn = event.turn;
    expect(ids.has(event.attackerId)).toBe(true);
    expect(ids.has(event.defenderId)).toBe(true);
    expect(event.attackerId).not.toBe(event.defenderId);
    expect(event.text.length).toBeGreaterThan(0);
    expect(event.damage).toBeGreaterThanOrEqual(0);

    for (const value of [
      event.attackerHealth,
      event.defenderHealth,
      event.attackerMomentum,
      event.defenderMomentum,
    ]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
      expect(Number.isFinite(value)).toBe(true);
    }

    const nextHealth = new Map<string, number>([
      [event.attackerId, event.attackerHealth],
      [event.defenderId, event.defenderHealth],
    ]);
    for (const [id, previous] of health) {
      expect(nextHealth.get(id) ?? previous).toBeLessThanOrEqual(previous);
    }
    health.set(event.attackerId, event.attackerHealth);
    health.set(event.defenderId, event.defenderHealth);

    if (event.escaped) {
      expect(event.type).toBe('reversal');
      expect(event.bigSpot).toBe(true);
      expect(event.damage).toBe(0);
    }
    if (event.kickout) {
      expect(event.bigSpot).toBe(true);
      expect(event.type).toBe('standard');
    }
  }

  const last = result.events[result.events.length - 1];
  expect(result.finalHealth[last.attackerId]).toBe(last.attackerHealth);
  expect(result.finalHealth[last.defenderId]).toBe(last.defenderHealth);
  expect(result.finalMomentum[last.attackerId]).toBe(last.attackerMomentum);
  expect(result.finalMomentum[last.defenderId]).toBe(last.defenderMomentum);

  if (result.method === 'pinfall') {
    expect(last.type).toBe('pinfall');
    expect(result.winnerId).toBe(last.attackerId);
    expect(result.loserId).toBe(last.defenderId);
    expect(result.winnerId).not.toBe(result.loserId);
    expect(last.text).toContain(winnerName(result, a, b));
    expect(result.events.some((event) => event.type === 'pinfall')).toBe(true);
  } else {
    expect(result.winnerId).toBeNull();
    expect(result.loserId).toBeNull();
    expect(result.events.some((event) => event.type === 'pinfall')).toBe(false);
    expect(last.moveCategory).toBe('draw');
  }
}

function winnerName(result: MatchResult, a: Wrestler, b: Wrestler): string {
  return result.winnerId === a.id ? a.ringName : b.ringName;
}

const MATCH_EVENT_CAP = 40 * 2 + 2;

describe('match engine', () => {
  it('replays the same match from the same seed', () => {
    const first = simulateMatch(SAMPLE_BOUT.home, SAMPLE_BOUT.away, { seed: SAMPLE_BOUT.seed });
    const second = simulateMatch(SAMPLE_BOUT.home, SAMPLE_BOUT.away, { seed: SAMPLE_BOUT.seed });
    expect(second).toEqual(first);
    expect(first.seed).toBe(SAMPLE_BOUT.seed);

    const other = simulateMatch(SAMPLE_BOUT.home, SAMPLE_BOUT.away, { seed: SAMPLE_BOUT.seed + 1 });
    expect(other.events.map((event) => event.text).join('\n')).not.toEqual(
      first.events.map((event) => event.text).join('\n'),
    );
  });

  it('does not mutate wrestlers or their promo buffs', () => {
    const buffed = wrestler({
      id: 'buffed',
      stats: { power: 50, agility: 50, technique: 50, micSkill: 50 },
      buffs: { power: 10, micSkill: 5 },
    });
    const before = JSON.stringify(buffed);
    simulateMatch(buffed, wrestler({ id: 'other' }), { seed: 4 });
    expect(JSON.stringify(buffed)).toBe(before);
  });

  it('rejects a wrestler matched against themself and unknown strategies', () => {
    const solo = wrestler({ id: 'solo' });
    expect(() => simulateMatch(solo, { ...solo }, { seed: 1 })).toThrow(/two different wrestlers/);
    expect(() =>
      simulateMatch(solo, wrestler({ id: 'other', strategy: 'showboat' as Strategy }), { seed: 1 }),
    ).toThrow(/unknown strategy/);
  });

  it('always finishes with legal health, momentum, and a pinfall or draw', () => {
    let draws = 0;
    for (let i = 0; i < ROSTER.length; i += 1) {
      for (let j = i + 1; j < ROSTER.length; j += 1) {
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
          const result = simulateMatch(ROSTER[i], ROSTER[j], { seed });
          assertMatchShape(result, ROSTER[i], ROSTER[j]);
          if (result.method === 'time_limit_draw') draws += 1;
        }
      }
    }
    expect(draws).toBeGreaterThan(0);

    const generatedA = wrestler({
      id: 'generated-a',
      stats: { power: 15, agility: 95, technique: 40, micSkill: 80 },
      strategy: 'high_risk_flyer',
    });
    const generatedB = wrestler({
      id: 'generated-b',
      stats: { power: 88, agility: 20, technique: 77, micSkill: 10 },
      strategy: 'technical_counter',
      buffs: { power: 30, agility: -10 },
    });
    for (let seed = 1; seed <= 30; seed += 1) {
      assertMatchShape(simulateMatch(generatedA, generatedB, { seed }), generatedA, generatedB);
    }
  });

  it('gives a much stronger wrestler the clear majority of matches', () => {
    const strong = wrestler({
      id: 'strong',
      ringName: 'Strong',
      stats: { power: 92, agility: 92, technique: 92, micSkill: 92 },
      strategy: 'aggressive_brawl',
    });
    const weak = wrestler({
      id: 'weak',
      ringName: 'Weak',
      stats: { power: 38, agility: 38, technique: 38, micSkill: 38 },
      strategy: 'aggressive_brawl',
    });
    const { aWins, bWins, draws } = tally(strong, weak, 200);
    expectBand(aWins, bWins, draws, 'strong vs weak', 0.8, 1);
    expect(aWins / 200).toBeGreaterThan(0.75);
  });

  it('keeps equal-stat strategy matchups inside a narrow edge', () => {
    const matches = 400;
    const pair = (strategy: Strategy, id: string) =>
      wrestler({
        id,
        ringName: id,
        strategy,
        stats: { power: 72, agility: 72, technique: 72, micSkill: 72 },
      });

    const brawlOverFlyer = tally(
      pair('aggressive_brawl', 'brawl'),
      pair('high_risk_flyer', 'flyer'),
      matches,
    );
    expectBand(brawlOverFlyer.aWins, brawlOverFlyer.bWins, brawlOverFlyer.draws, 'brawl vs flyer', 0.57, 0.66);

    const flyerOverCounter = tally(
      pair('high_risk_flyer', 'flyer-b'),
      pair('technical_counter', 'counter'),
      matches,
    );
    expectBand(
      flyerOverCounter.aWins,
      flyerOverCounter.bWins,
      flyerOverCounter.draws,
      'flyer vs counter',
      0.57,
      0.66,
    );

    const counterOverBrawl = tally(
      pair('technical_counter', 'counter-b'),
      pair('aggressive_brawl', 'brawl-b'),
      matches,
    );
    expectBand(
      counterOverBrawl.aWins,
      counterOverBrawl.bWins,
      counterOverBrawl.draws,
      'counter vs brawl',
      0.57,
      0.66,
    );
  });

  it('gives a 50-point gap in each stat a comparable win rate', () => {
    const base = { power: 70, agility: 70, technique: 70, micSkill: 70 };
    const stats = ['power', 'agility', 'technique', 'micSkill'] as const;
    for (const stat of stats) {
      const higher = wrestler({
        id: `${stat}-high`,
        ringName: `${stat} high`,
        stats: { ...base, [stat]: 90 },
      });
      const lower = wrestler({
        id: `${stat}-low`,
        ringName: `${stat} low`,
        stats: { ...base, [stat]: 40 },
      });
      const { aWins, bWins, draws } = tally(higher, lower, 300);
      expectBand(aWins, bWins, draws, `${stat} 90 vs 40`, 0.62, 0.78);
    }
  });

  it('treats promo buffs as a real in-match advantage', () => {
    const base = {
      stats: { power: 64, agility: 64, technique: 64, micSkill: 64 },
      strategy: 'technical_counter' as const,
    };
    const boosted = wrestler({
      id: 'boosted',
      ringName: 'Boosted',
      ...base,
      buffs: { power: 20, agility: 20, technique: 20, micSkill: 20 },
    });
    const plain = wrestler({ id: 'plain', ringName: 'Plain', ...base });
    const { aWins, bWins, draws } = tally(boosted, plain, 200);
    expectBand(aWins, bWins, draws, 'promo buffs', 0.62, 1);
  });

  it('encodes the strategy triangle', () => {
    expect(strategyBeats('aggressive_brawl', 'high_risk_flyer')).toBe(true);
    expect(strategyBeats('high_risk_flyer', 'technical_counter')).toBe(true);
    expect(strategyBeats('technical_counter', 'aggressive_brawl')).toBe(true);
    expect(strategyBeats('aggressive_brawl', 'technical_counter')).toBe(false);
    expect(strategyBeats('high_risk_flyer', 'aggressive_brawl')).toBe(false);
    expect(strategyBeats('technical_counter', 'high_risk_flyer')).toBe(false);
  });
});
