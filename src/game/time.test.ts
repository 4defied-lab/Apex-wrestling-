import { describe, expect, it } from '@jest/globals';

import { nextSundayShow } from './time';

describe('next Sunday show', () => {
  it('lands on the coming Sunday at 19:00 when today is earlier in the week', () => {
    const thursday = new Date(2026, 11, 3, 12, 0, 0);
    const show = nextSundayShow(thursday);
    expect(show.getDay()).toBe(0);
    expect(show.getHours()).toBe(19);
    expect(show.getDate()).toBe(6);
  });

  it('uses this Sunday when the bell has not rung yet', () => {
    const sundayMorning = new Date(2026, 11, 6, 11, 0, 0);
    const show = nextSundayShow(sundayMorning);
    expect(show.getDate()).toBe(6);
    expect(show.getHours()).toBe(19);
  });

  it('rolls to the following Sunday after the show has started', () => {
    const sundayNight = new Date(2026, 11, 6, 19, 30, 0);
    const show = nextSundayShow(sundayNight);
    expect(show.getDate()).toBe(13);
    expect(show.getHours()).toBe(19);
  });
});
