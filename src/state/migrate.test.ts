import { describe, expect, it } from '@jest/globals';

import { buildLeaderboard } from '../game/rankings';
import { NOVA_LOOK } from '../game/creation';
import { createInitialState } from './initialState';
import { migratePlayerState } from './migrate';
import { playerReducer } from './playerReducer';

describe('save migration', () => {
  it('keeps a Nova Quell career that was saved before creation existed', () => {
    const legacy = {
      wrestler: {
        id: 'player-nova-quell',
        ringName: 'Nova Quell',
        nickname: 'The Unfinished Verse',
        alignment: 'face',
        stats: { power: 64, agility: 68, technique: 61, micSkill: 70 },
        signatureMove: 'Verse Breaker',
        finisher: 'Last Line',
        strategy: 'high_risk_flyer',
      },
      energy: 70,
      energyUpdatedAt: 50,
      cash: 16000,
      tokens: 45,
      record: { wins: 3, losses: 1, draws: 0 },
      titleHolders: {
        'apex-crown': 'malachai-graves',
        'meridian-strap': 'sable-quill',
        'scrap-iron': 'bront-voss',
      },
      promoBuff: null,
      lastPromoDay: null,
      news: [{ id: 'old', text: 'Dirt Sheet: Nova Quell is cleared to work the Arena.' }],
      elo: { 'player-nova-quell': 1100, 'kaden-vortex': 1200 },
      opponentId: 'kaden-vortex',
      challenge: null,
      lastSettledSeed: null,
    };
    const migrated = migratePlayerState(legacy);
    expect(migrated).not.toBeNull();
    if (!migrated) return;
    expect(migrated.hasCreated).toBe(true);
    expect(migrated.playerAge).toBe(18);
    expect(migrated.playerLeague).toBe('yard');
    expect(migrated.wrestler.ringName).toBe('Nova Quell');
    expect(migrated.wrestler.stats.agility).toBe(68);
    expect(migrated.cash).toBe(16000);
    expect(migrated.record.wins).toBe(3);
    expect(migrated.look).toEqual(NOVA_LOOK);
    expect(migrated.rosterRecords['malachai-graves']?.wins).toBeGreaterThan(0);
    expect(migrated.elo['player-nova-quell']).toBe(1100);
  });

  it('rejects a save with no wrestler', () => {
    expect(migratePlayerState({ cash: 10 })).toBeNull();
    expect(migratePlayerState(null)).toBeNull();
  });
});

describe('result updates the board', () => {
  it('moves Elo, the opponent record, and a title after a win', () => {
    const start = createInitialState(1_700_000_000_000);
    const created = playerReducer(start, {
      type: 'createWrestler',
      wrestler: start.wrestler,
      look: start.look,
      age: 18,
      newsId: 'debut',
    });
    const opponentId = 'malachai-graves';
    const lossesBefore = created.rosterRecords[opponentId]?.losses ?? 0;
    const next = playerReducer(created, {
      type: 'finishMatch',
      payload: {
        opponentId,
        outcome: 'win',
        cash: 900,
        titleId: 'apex-crown',
        seed: 99,
        summary: 'Dirt Sheet: Nova Quell takes the Apex Crown from Malachai Graves.',
      },
    });
    expect(next.record.wins).toBe(1);
    expect(next.elo[next.wrestler.id]).toBeGreaterThan(created.elo[created.wrestler.id] ?? 0);
    expect(next.elo[opponentId]).toBeLessThan(created.elo[opponentId] ?? 0);
    expect(next.rosterRecords[opponentId]?.losses).toBe(lossesBefore + 1);
    expect(next.titleHolders['apex-crown']).toBe(next.wrestler.id);
    expect(next.cash).toBe(created.cash + 900);

    const names: Record<string, string> = {
      [next.wrestler.id]: next.wrestler.ringName,
      [opponentId]: 'Malachai Graves',
    };
    const before = buildLeaderboard(created.elo, names);
    const after = buildLeaderboard(next.elo, names);
    const rank = (rows: typeof before, id: string) => rows.findIndex((row) => row.id === id);
    expect(rank(after, next.wrestler.id)).toBeLessThanOrEqual(rank(before, next.wrestler.id));
    expect(rank(after, opponentId)).toBeGreaterThanOrEqual(rank(before, opponentId));
  });
});
