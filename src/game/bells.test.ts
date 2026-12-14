import { describe, expect, it } from '@jest/globals';

import { BELL_SLOTS } from '../../shared/clock';

describe('daily bells', () => {
  it('books three title defences a day at fixed Johannesburg hours', () => {
    expect(BELL_SLOTS.map((slot) => slot.hour)).toEqual([10, 15, 20]);
    expect(BELL_SLOTS.map((slot) => slot.id)).toEqual(['morning', 'afternoon', 'evening']);
  });
});
