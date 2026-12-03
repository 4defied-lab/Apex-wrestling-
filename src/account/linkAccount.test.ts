import { describe, expect, it } from '@jest/globals';

import { createInitialState } from '../state/initialState';
import { playerReducer } from '../state/playerReducer';
import { linkAccount } from './linkAccount';

describe('one wrestler per account', () => {
  it('migrates an existing career onto a new account id', () => {
    const career = createInitialState(1_700_000_000_000);
    career.hasCreated = true;
    const linked = linkAccount(null, career, 1_700_000_000_000);
    expect(linked.account.id.startsWith('acct-')).toBe(true);
    expect(linked.account.activeWrestlerId).toBe(career.wrestler.id);
    expect(linked.career?.accountId).toBe(linked.account.id);
  });

  it('refuses a second wrestler while one is active, then allows one after retirement', () => {
    const start = createInitialState(1_700_000_000_000);
    const active = playerReducer(start, {
      type: 'createWrestler',
      wrestler: { ...start.wrestler, ringName: 'Nova Quell' },
      look: start.look,
      age: 18,
      newsId: 'debut',
    });
    const blocked = playerReducer(active, {
      type: 'createWrestler',
      wrestler: { ...start.wrestler, ringName: 'Someone Else' },
      look: start.look,
      age: 18,
      newsId: 'second',
    });
    expect(blocked).toBe(active);
    expect(blocked.wrestler.ringName).toBe('Nova Quell');

    const retired = playerReducer(active, { type: 'retireWrestler', retiredOn: '2026-12-03' });
    expect(retired.hasCreated).toBe(false);
    expect(retired.hallOfFame[0]?.ringName).toBe('Nova Quell');
    expect(retired.hallOfFame[0]?.id).toBe(active.wrestler.id);

    const next = playerReducer(retired, {
      type: 'createWrestler',
      wrestler: { ...start.wrestler, ringName: 'Ivo Marsh' },
      look: start.look,
      age: 18,
      newsId: 'second',
    });
    expect(next.hasCreated).toBe(true);
    expect(next.wrestler.ringName).toBe('Ivo Marsh');
    expect(next.wrestler.id).not.toBe(retired.hallOfFame[0]?.id);
    expect(next.hallOfFame).toHaveLength(1);
  });
});
