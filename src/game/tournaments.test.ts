import { describe, expect, it } from '@jest/globals';

import { createInitialState } from '../state/initialState';
import { defenceCount, dueSlots, primaryTitleId, slotsForDay, TOURNAMENT_SLOTS, autoDefence } from './tournaments';

describe('daily tournaments', () => {
  it('books three title defences every day', () => {
    const slots = slotsForDay('2026-12-03', 'yard');
    expect(slots).toHaveLength(3);
    expect(slots.map((slot) => slot.slot)).toEqual(['morning', 'afternoon', 'evening']);
    expect(TOURNAMENT_SLOTS.map((slot) => slot.hour)).toEqual([10, 15, 20]);
    expect(primaryTitleId('apex')).toBe('apex-crown');
  });

  it('counts three champion defences once the day is resolved', () => {
    const state = createInitialState(Date.UTC(2026, 11, 3, 21, 0, 0));
    const evening = new Date(2026, 11, 3, 21, 0, 0);
    expect(dueSlots('2026-12-03', evening)).toHaveLength(3);
    const titleId = primaryTitleId('yard');
    const results = (['morning', 'afternoon', 'evening'] as const).flatMap((slot) => {
      const result = autoDefence(state, 'yard', slot, '2026-12-03');
      return result ? [result] : [];
    });
    expect(results).toHaveLength(3);
    expect(defenceCount(results, titleId, '2026-12-03')).toBe(3);
    expect(new Set(results.map((result) => result.championId)).size).toBe(1);
    expect(results.every((result) => result.challengerId !== result.championId)).toBe(true);
  });
});
